// The library: every movie and show tracked, with its status, rating, watched episodes and collections, and the
// collection groups that sort collections into axes such as Mood or Franchise. TMDB fills in what titles are.

// ── Imports ──────────────────────────────────────────────────────────────────

import { today } from "@x-tech-laboratories/x-app/dates";
import { and, asc, count, eq, inArray, or, sql, synced_tables } from "@x-tech-laboratories/x-app/drizzle";
import { read_setting } from "@x-tech-laboratories/x-app/settings";
import { in_transaction, type SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import { feature_settings } from "../settings.ts";
import { Background, define_feature, drizzle_of, new_id } from "../feature.ts";
import { merge_columns, merge_ids, type SourceAnswers } from "../merging.ts";
import { clean_other_ids, other_id_path, with_typed_other_ids, type OtherCatalog, type OtherIds } from "../other_ids.ts";
import { move_settings_into_plugins, open_plugin_host } from "../plugins/host.ts";
import type { TransferFile, TransferInput, TransferReport } from "../transfer.ts";
import { library_api } from "./api.ts";
import { migrations } from "./migrations/index.ts";
import {
  episodes_in,
  format_episodes,
  is_status,
  parse_media_link,
  shares_an_id,
  status_from_progress,
  title_key,
  type Collection,
  type CollectionGroup,
  type EpisodeRange,
  type LibraryTitle,
  type MediaType,
  type Seasons,
  type Status,
  type Title,
  type TitleIds,
} from "./model.ts";
import { library_collection_groups, library_collections, library_episodes, library_tables, library_title_collections, library_titles } from "./schema.ts";
import { moved_library_keys, tmdb_manifest } from "./manifests.ts";
import { empty_title, title_catalog_plugins, type CatalogHit, type CatalogTitle, type TitleCatalog } from "./plugins.ts";
import { library_secret_settings, library_setting_defaults } from "./settings.ts";
import { export_library_csv, export_library_json, import_library_file } from "./transfer.ts";
import { resolve_details, type Tmdb, type TmdbDetails, type TmdbFullDetails, type TmdbTitle } from "./tmdb.ts";

// ── Shapes ───────────────────────────────────────────────────────────────────

export interface Library {
  titles: LibraryTitle[];
  collections: Collection[];
  groups: CollectionGroup[];
}

export interface SearchResult extends TmdbTitle {
  // The library's title with any of the same ids, or "" when it is not tracked.
  tracked_id: string;
}

export interface TitleSearchResult extends CatalogHit {
  // The catalogues this result came from, first the one that found it first.
  sources: string[];
  // The library's title with any of the same ids, or "" when it is not tracked.
  tracked_id: string;
}

export interface TitleSearch {
  results: TitleSearchResult[];
  // Catalogues that failed or were left out, by name with why, such as "TMDB: Set a TMDB API key in Settings first.".
  failures: string[];
  // Each catalogue's name by its source, for the ones a result came from.
  labels: Record<string, string>;
}

export interface Added {
  id: string;
  name: string;
  existed: boolean;
}

export interface TitleDetails extends TmdbFullDetails {
  title: LibraryTitle;
}

export interface RefreshReport {
  total: number;
  metadata_updated: number;
  status_updated: number;
  failed: number;
}

// The latest refresh on this database since it opened: how far it has got, and its report once it has finished.
export interface LibraryRefresh {
  state: "none" | "running" | "done" | "failed";
  done: number;
  total: number;
  started_at: string;
  finished_at: string;
  report: RefreshReport | null;
  error: string;
}

export interface ImportReport {
  added: number;
  updated: number;
}

// ── Settings ─────────────────────────────────────────────────────────────────

type LibrarySetting = keyof typeof library_setting_defaults;

export function setting<Key extends LibrarySetting>(database: SqlDatabase, key: Key): (typeof library_setting_defaults)[Key] {
  return (read_setting(database, key) ?? library_setting_defaults[key]) as never;
}

// TMDB when its plugin is on and has its key, else null.
export async function tmdb_if_ready(database: SqlDatabase): Promise<Tmdb | null> {
  const catalog = (await open_plugin_host(database, title_catalog_plugins)).provider("title_catalog", "tmdb")?.value;
  return catalog?.client ?? null;
}

// TMDB, or why it cannot be asked: its plugin is off or its key is not set.
export async function tmdb_of(database: SqlDatabase): Promise<Tmdb> {
  const catalog = (await open_plugin_host(database, title_catalog_plugins)).provider("title_catalog", "tmdb")?.value;
  if (!catalog) throw new Error(`The ${tmdb_manifest.name} plugin is off; turn it on in Settings.`);
  if (!catalog.client) throw new Error(catalog.missing);
  return catalog.client;
}

// The catalogues whose plugins are on; one waiting for its key is left out unless asked for with every.
async function catalogs_of(database: SqlDatabase, every = false): Promise<TitleCatalog[]> {
  const catalogs = (await open_plugin_host(database, title_catalog_plugins)).providers("title_catalog").map((provided) => provided.value);
  return every ? catalogs : catalogs.filter((catalog) => !catalog.missing);
}

// How many titles a refresh asks TMDB about at once, well under TMDB's rate limit.
export const refresh_concurrency = 8;

// ── Reading ──────────────────────────────────────────────────────────────────

function read_seasons(database: SqlDatabase, title_id: string): Seasons {
  const seasons: Seasons = new Map();
  const rows = drizzle_of(database).select({ season: library_episodes.season, episode: library_episodes.episode }).from(library_episodes).where(eq(library_episodes.title_id, title_id)).all();
  for (const row of rows) seasons.set(row.season, (seasons.get(row.season) ?? new Set()).add(row.episode));
  return seasons;
}

function as_title(row: typeof library_titles.$inferSelect): Title {
  return { ...row, other_ids: clean_other_ids(row.other_ids), media_type: row.media_type === "show" ? "show" : "movie", status: is_status(row.status) ? row.status : "planned" };
}

export function list_titles(database: SqlDatabase, ids?: string[]): LibraryTitle[] {
  const db = drizzle_of(database);
  const rows = ids ? db.select().from(library_titles).where(inArray(library_titles.id, ids)).all() : db.select().from(library_titles).orderBy(asc(library_titles.name)).all();
  const links = db.select().from(library_title_collections).all();
  const collections_of = new Map<string, string[]>();
  for (const link of links) collections_of.set(link.title_id, [...(collections_of.get(link.title_id) ?? []), link.collection_id]);
  return rows.map((row) => {
    const seasons = row.media_type === "show" ? read_seasons(database, row.id) : new Map();
    let watched_count = 0;
    for (const episodes of seasons.values()) watched_count += episodes.size;
    return { ...as_title(row), collection_ids: collections_of.get(row.id) ?? [], watched_count, watched_episodes: format_episodes(seasons) };
  });
}

export function require_title(database: SqlDatabase, id: string): LibraryTitle {
  const [title] = list_titles(database, [id]);
  if (!title) throw new Error("That title is not in the library.");
  return title;
}

// The library's title with any of the ids given, so sources that know a title by different ids land on one row; a TMDB or Trakt id matches only a title of the same type.
export function find_title(database: SqlDatabase, ids: Partial<TitleIds> & { media_type: MediaType; other_ids?: OtherIds }): string {
  const key = title_key(ids);
  const db = drizzle_of(database);
  if (key && db.select({ id: library_titles.id }).from(library_titles).where(eq(library_titles.id, key)).get()) return key;
  const matches = [
    ids.tmdb_id ? and(eq(library_titles.tmdb_id, String(ids.tmdb_id)), eq(library_titles.media_type, ids.media_type)) : undefined,
    ids.imdb_id ? eq(library_titles.imdb_id, String(ids.imdb_id)) : undefined,
    ids.trakt_id ? and(eq(library_titles.trakt_id, String(ids.trakt_id)), eq(library_titles.media_type, ids.media_type)) : undefined,
    ...Object.entries(clean_other_ids(ids.other_ids)).map(([source, id]) => sql`json_extract(${library_titles.other_ids}, ${other_id_path(source)}) = ${id}`),
  ].filter((match) => match !== undefined);
  if (matches.length === 0) return "";
  return db.select({ id: library_titles.id }).from(library_titles).where(or(...matches)).get()?.id ?? "";
}

// ── Writing ──────────────────────────────────────────────────────────────────

// An episode already watched keeps the day it was first marked.
export function write_episodes(database: SqlDatabase, title_id: string, episodes: { season: number; episode: number; watched_at?: string }[], watched: boolean): void {
  const db = drizzle_of(database);
  const marked_on = today();
  for (const { season, episode, watched_at } of episodes) {
    const where = and(eq(library_episodes.title_id, title_id), eq(library_episodes.season, season), eq(library_episodes.episode, episode));
    if (watched) db.insert(library_episodes).values({ title_id, season, episode, watched_at: watched_at || marked_on }).onConflictDoNothing().run();
    else db.delete(library_episodes).where(where).run();
  }
}

// A show's status follows how many of its episodes are watched.
export function settle_status(database: SqlDatabase, title_id: string): Status {
  const db = drizzle_of(database);
  const row = db.select({ total: library_titles.total_episodes }).from(library_titles).where(eq(library_titles.id, title_id)).get();
  const watched = db.select({ watched: count() }).from(library_episodes).where(eq(library_episodes.title_id, title_id)).get()!.watched;
  const status = status_from_progress(watched, row?.total ?? 0);
  db.update(library_titles).set({ status }).where(eq(library_titles.id, title_id)).run();
  return status;
}

function metadata_of(details: CatalogTitle) {
  return {
    tmdb_id: details.tmdb_id,
    other_ids: JSON.stringify(details.other_ids),
    name: details.name,
    year: details.year,
    overview: details.overview,
    poster_path: details.poster_path,
    genres: details.genres,
    runtime: details.runtime,
  };
}

// What the catalogues say replaces what was there; a value they no longer give is kept, and other catalogues' ids join
// the ones the title had.
function keep_known<Fields extends Record<string, string | number>>(row: Record<string, unknown>, fields: Fields): Fields {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => {
      if (key === "other_ids") return [key, JSON.stringify({ ...clean_other_ids(row.other_ids), ...clean_other_ids(value) })];
      return [key, value === "" || value === 0 ? row[key] : value];
    }),
  ) as Fields;
}

// TMDB's answer in a catalogue's shape.
function from_tmdb(details: TmdbDetails): CatalogTitle {
  const { season_counts: _season_counts, ...rest } = details;
  return { ...rest, other_ids: {} };
}

// A title already tracked keeps its status, rating and progress; only what the catalogues say of it is refreshed.
function add_details(database: SqlDatabase, details: CatalogTitle): Added {
  const db = drizzle_of(database);
  const existing = find_title(database, details);
  if (existing) {
    const row = db.select().from(library_titles).where(eq(library_titles.id, existing)).get()!;
    db.update(library_titles)
      .set({ ...keep_known(row, metadata_of(details)), imdb_id: details.imdb_id || row.imdb_id, total_episodes: details.total_episodes || row.total_episodes })
      .where(eq(library_titles.id, existing))
      .run();
    return { id: existing, name: details.name, existed: true };
  }
  const id = title_key(details);
  const status = setting(database, "library.default_status");
  db.insert(library_titles)
    .values({ id, ...metadata_of(details), imdb_id: details.imdb_id, media_type: details.media_type, status: is_status(status) ? status : "planned", total_episodes: details.total_episodes, added_at: today() })
    .run();
  return { id, name: details.name, existed: false };
}

function group_named(database: SqlDatabase, name: string): string {
  const db = drizzle_of(database);
  const groups = db.select().from(library_collection_groups).all();
  const found = groups.find((group) => group.name.toLowerCase() === name.toLowerCase());
  if (found) return found.id;
  const id = new_id();
  db.insert(library_collection_groups).values({ id, name, position: groups.length }).run();
  return id;
}

// ── Catalogues ───────────────────────────────────────────────────────────────

// Each catalogue's own answer, its name and the failures, kept for the merge window.
interface Heard {
  answers: Record<string, CatalogTitle>;
  labels: Record<string, string>;
  failures: string[];
}

const nothing_heard = (): Heard => ({ answers: {}, labels: {}, failures: [] });

// A catalogue's failure by its name, once; TMDB's own errors already start with it.
function failure_of(label: string, error: unknown): string {
  const message = (error as Error).message;
  return message.startsWith(`${label}:`) ? message : `${label}: ${message}`;
}

// The first answer wins where both say something; the second fills what the first lacks.
function merge_answers(first: CatalogTitle, second: CatalogTitle): CatalogTitle {
  const filled = Object.fromEntries(Object.entries(first).map(([key, value]) => [key, value === "" || value === 0 ? second[key as keyof CatalogTitle] : value]));
  return { ...(filled as unknown as CatalogTitle), other_ids: { ...second.other_ids, ...first.other_ids } };
}

// Where the catalogues start on a tracked title: its ids alone.
function start_of(title: Title): CatalogTitle {
  return { ...empty_title(title.media_type), tmdb_id: title.tmdb_id, imdb_id: title.imdb_id, other_ids: { ...title.other_ids } };
}

// What every catalogue that knows the title says: each other catalogue by its own id first, for the TMDB or IMDb id it
// may know, then TMDB, whose answer wins where they differ. Each may fail alone; the title is refused only when none answered.
async function gather(database: SqlDatabase, start: CatalogTitle, heard: Heard = nothing_heard()): Promise<CatalogTitle> {
  const catalogs = await catalogs_of(database, true);
  let ids = { tmdb_id: start.tmdb_id, imdb_id: start.imdb_id };
  const ask = async (catalog: TitleCatalog, lookup: () => Promise<CatalogTitle>) => {
    heard.labels[catalog.source] = catalog.label;
    try {
      const found = await lookup();
      heard.answers[catalog.source] = found;
      ids = { tmdb_id: ids.tmdb_id || found.tmdb_id, imdb_id: ids.imdb_id || found.imdb_id };
    } catch (error) {
      heard.failures.push(failure_of(catalog.label, error));
    }
  };
  for (const catalog of catalogs) {
    const id = start.other_ids[catalog.source];
    if (catalog.source === "tmdb" || !id || !catalog.title) continue;
    if (catalog.missing) heard.failures.push(`${catalog.label}: ${catalog.missing}`);
    else await ask(catalog, () => catalog.title!(start.media_type, id));
  }
  if (ids.tmdb_id || ids.imdb_id) {
    const tmdb = catalogs.find((catalog) => catalog.source === "tmdb");
    if (!tmdb) heard.failures.push(`TMDB: The ${tmdb_manifest.name} plugin is off; turn it on in Settings.`);
    else if (!tmdb.client) heard.failures.push(`${tmdb.label}: ${tmdb.missing}`);
    else await ask(tmdb, async () => from_tmdb(await resolve_details(tmdb.client!, start.media_type, ids.tmdb_id, ids.imdb_id)));
  }
  const found = [heard.answers.tmdb, ...Object.entries(heard.answers).flatMap(([source, answer]) => (source === "tmdb" ? [] : [answer]))].filter((answer) => answer !== undefined);
  if (found.length === 0) throw new Error(heard.failures.join("; ") || "No catalogue knows that title.");
  return [...found, start].reduce(merge_answers);
}

// Every catalogue searched at once, the same title found by two joined; one failing, or left out for want of a key,
// leaves the others' answers.
async function search_everywhere(database: SqlDatabase, query: string, media_type: MediaType | "all"): Promise<TitleSearch> {
  const catalogs = await catalogs_of(database, true);
  const failures = catalogs.filter((catalog) => catalog.missing).map((catalog) => `${catalog.label}: ${catalog.missing}`);
  const searches = catalogs.filter((catalog) => !catalog.missing && catalog.search);
  if (searches.length === 0) throw new Error(failures.join("; ") || `Every catalogue is off; turn ${tmdb_manifest.name} on in Settings.`);
  const settled = await Promise.allSettled(searches.map((catalog) => catalog.search!(query, media_type)));
  const joined: (CatalogHit & { sources: string[] })[] = [];
  settled.forEach((result, index) => {
    const catalog = searches[index]!;
    if (result.status === "rejected") return void failures.push(failure_of(catalog.label, result.reason));
    for (const hit of result.value) {
      const same = joined.find((each) => each.media_type === hit.media_type && shares_an_id(each, hit));
      if (!same) joined.push({ ...hit, sources: [catalog.source] });
      else Object.assign(same, { ...merge_answers({ ...empty_title(same.media_type), ...same }, { ...empty_title(hit.media_type), ...hit }), sources: [...same.sources, catalog.source] });
    }
  });
  if (settled.every((result) => result.status === "rejected")) throw new Error(failures.join("; "));
  const results = joined.map(({ tmdb_id, imdb_id, other_ids, media_type: type, name, year, overview, poster_path, sources }) => ({
    tmdb_id,
    imdb_id,
    other_ids,
    media_type: type,
    name,
    year,
    overview,
    poster_path,
    sources,
    tracked_id: find_title(database, { media_type: type, tmdb_id, imdb_id, other_ids }),
  }));
  return { results, failures, labels: Object.fromEntries(searches.map((catalog) => [catalog.source, catalog.label])) };
}

// A movie or show by any ids the catalogues know it by; another catalogue's must be on.
async function add_by_ids(database: SqlDatabase, media_type: MediaType, ids: { tmdb_id?: string; imdb_id?: string; other_ids?: OtherIds }): Promise<Added> {
  if (media_type !== "movie" && media_type !== "show") throw new Error("A title is a movie or a show.");
  const start = { ...empty_title(media_type), tmdb_id: String(ids.tmdb_id ?? "").trim(), imdb_id: String(ids.imdb_id ?? "").trim(), other_ids: clean_other_ids(ids.other_ids) };
  if (!title_key(start)) throw new Error("Give a TMDB id, an IMDb id or another catalogue's id.");
  const on = await catalogs_of(database, true);
  for (const source of Object.keys(start.other_ids)) if (!on.some((catalog) => catalog.source === source)) throw new Error(`No catalogue named ${source} is on.`);
  return add_details(database, await gather(database, start));
}

// ── Merging ──────────────────────────────────────────────────────────────────

const title_merge_columns = {
  ...Object.fromEntries(["tmdb_id", "imdb_id", "trakt_id", "media_type", "name", "year", "overview", "poster_path", "cover_file", "cover_file_from", "genres", "status", "notes", "last_watched", "added_at"].map((key) => [key, "text"])),
  runtime: "number",
  total_episodes: "number",
  rating: "nullable_number",
} as const;

// What each catalogue says of a tracked title, TMDB first, for picking what to keep field by field.
async function title_sources(database: SqlDatabase, title: LibraryTitle): Promise<SourceAnswers> {
  const heard = nothing_heard();
  await gather(database, start_of(title), heard).catch(() => undefined);
  const sources = Object.keys(heard.answers).sort((first, second) => Number(second === "tmdb") - Number(first === "tmdb"));
  const answers = sources.map((source) => {
    const found = heard.answers[source]!;
    const { other_ids: _other_ids, ...values } = metadata_of(found);
    return { source, label: heard.labels[source] ?? source, values: { ...values, imdb_id: found.imdb_id, media_type: found.media_type, total_episodes: found.total_episodes } };
  });
  return { answers, failures: heard.failures };
}

// The titles merged become the one kept: it takes the values given and every watched episode and collection of the
// others, and the others are removed.
function merge_into(database: SqlDatabase, ids: string[], keep: string, values: Record<string, unknown>): LibraryTitle {
  const merged = merge_ids(ids, keep);
  for (const id of merged) require_title(database, id);
  const fields = merge_columns(values, title_merge_columns);
  if (fields.status !== undefined && !is_status(fields.status)) throw new Error(`Unknown status: ${String(fields.status)}.`);
  if (fields.media_type !== undefined && fields.media_type !== "movie" && fields.media_type !== "show") throw new Error("A title is a movie or a show.");
  const db = drizzle_of(database);
  for (const key of ["tmdb_id", "imdb_id", "trakt_id"] as const) {
    const value = fields[key];
    if (typeof value !== "string" || !value) continue;
    const other = db.select({ id: library_titles.id, name: library_titles.name }).from(library_titles).where(eq(library_titles[key], value)).all().find((row) => !merged.includes(row.id));
    if (other) throw new Error(`${other.name} already has that id; merge it too, or remove one of the two titles first.`);
  }
  const others = merged.filter((id) => id !== keep);
  // Every merged title's other ids stay, the kept one's winning where two name one catalogue.
  const other_ids = Object.assign({}, ...[...others, keep].map((id) => require_title(database, id).other_ids)) as OtherIds;
  in_transaction(database, () => {
    if (others.length > 0) {
      write_episodes(database, keep, db.select().from(library_episodes).where(inArray(library_episodes.title_id, others)).all(), true);
      for (const link of db.select().from(library_title_collections).where(inArray(library_title_collections.title_id, others)).all()) {
        db.insert(library_title_collections).values({ title_id: keep, collection_id: link.collection_id }).onConflictDoNothing().run();
      }
      db.delete(library_titles).where(inArray(library_titles.id, others)).run();
    }
    db.update(library_titles).set({ ...fields, other_ids: JSON.stringify(other_ids) }).where(eq(library_titles.id, keep)).run();
  });
  return require_title(database, keep);
}

// ── Refreshing ───────────────────────────────────────────────────────────────

const no_refresh: LibraryRefresh = { state: "none", done: 0, total: 0, started_at: "", finished_at: "", report: null, error: "" };
const refreshes = new WeakMap<SqlDatabase, LibraryRefresh>();
const running_work = new WeakMap<SqlDatabase, Promise<void>>();

function snapshot_of(refresh: LibraryRefresh): LibraryRefresh {
  return { ...refresh, report: refresh.report && { ...refresh.report } };
}

// Fetches every title's metadata again, fills in missing ids and episode counts, and sets each show's status from its
// episodes, counting each title as it goes; it never changes a rating or unwatches an episode.
// Asks the catalogues about one title again and writes what they say: true when something changed, false when not or
// when none of them can be asked about it; throws when asking failed.
async function refresh_details(database: SqlDatabase, title: LibraryTitle, tmdb_ready: boolean, others: TitleCatalog[]): Promise<boolean> {
  if (!tmdb_ready && !others.some((catalog) => title.other_ids[catalog.source])) return false;
  const details = await gather(database, start_of(title));
  const row: Record<string, unknown> = { ...title, other_ids: JSON.stringify(title.other_ids) };
  const fields = {
    ...keep_known(row, metadata_of(details)),
    imdb_id: details.imdb_id || title.imdb_id,
    total_episodes: details.total_episodes || title.total_episodes,
  };
  if (!Object.entries(fields).some(([key, value]) => value !== row[key])) return false;
  drizzle_of(database).update(library_titles).set(fields).where(eq(library_titles.id, title.id)).run();
  return true;
}

// The catalogues besides TMDB that can be asked for a title by their own id.
async function other_title_catalogs(database: SqlDatabase): Promise<TitleCatalog[]> {
  return (await catalogs_of(database)).filter((catalog) => catalog.source !== "tmdb" && catalog.title);
}

// The title keeps its own id and everything about it; only other catalogues' ids change, and then it is asked about again.
async function set_ids(database: SqlDatabase, id: string, ids: { other_ids?: Record<string, string> }): Promise<LibraryTitle> {
  const title = require_title(database, id);
  const typed = Object.fromEntries(Object.entries(ids.other_ids ?? {}).filter(([source]) => source !== "tmdb"));
  const other_ids = with_typed_other_ids(title.other_ids, typed);
  const db = drizzle_of(database);
  in_transaction(database, () => {
    for (const source of Object.keys(typed)) {
      if (!other_ids[source]) continue;
      const match = sql`json_extract(${library_titles.other_ids}, ${other_id_path(source)}) = ${other_ids[source]}`;
      const other = db.select({ id: library_titles.id, name: library_titles.name }).from(library_titles).where(match).all().find((row) => row.id !== id);
      if (other) throw new Error(`${other.name} already has that ${source} id; remove one of the two titles first.`);
    }
    db.update(library_titles).set({ other_ids: JSON.stringify(other_ids) }).where(eq(library_titles.id, id)).run();
  });
  await refresh_details(database, require_title(database, id), !!(await tmdb_if_ready(database)), await other_title_catalogs(database)).catch(() => false);
  return require_title(database, id);
}

async function run_refresh(database: SqlDatabase, refresh: LibraryRefresh): Promise<void> {
  try {
    const titles = list_titles(database);
    const report: RefreshReport = { total: titles.length, metadata_updated: 0, status_updated: 0, failed: 0 };
    refresh.total = titles.length;
    const tmdb_ready = !!(await tmdb_if_ready(database));
    const others = await other_title_catalogs(database);
    const refresh_title = async (title: LibraryTitle): Promise<void> => {
      try {
        if (await refresh_details(database, title, tmdb_ready, others)) report.metadata_updated++;
      } catch {
        report.failed++;
      }
      if (title.media_type === "show" && settle_status(database, title.id) !== title.status) report.status_updated++;
      refresh.done++;
    };
    // A few titles at a time, so a large library finishes soon without crowding TMDB.
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < titles.length) await refresh_title(titles[next++]!);
    };
    await Promise.all(Array.from({ length: refresh_concurrency }, worker));
    Object.assign(refresh, { state: "done", report });
  } catch (error) {
    Object.assign(refresh, { state: "failed", error: (error as Error).message });
  }
  refresh.finished_at = new Date().toISOString();
}

// ── Feature ──────────────────────────────────────────────────────────────────

export const library_feature = define_feature({
  id: "library",
  migrations: migrations.map((migration) => migration.statements),
  tables: synced_tables(library_tables, { map_columns: { library_titles: ["other_ids"] } }),
  settings: feature_settings(library_setting_defaults, library_secret_settings),
  on_open: (database: SqlDatabase) => move_settings_into_plugins(database, moved_library_keys),
  methods: {
    list_library: (database: SqlDatabase): Library => {
      const db = drizzle_of(database);
      return {
        titles: list_titles(database),
        collections: db.select().from(library_collections).orderBy(asc(library_collections.name)).all(),
        groups: db.select().from(library_collection_groups).orderBy(asc(library_collection_groups.position), asc(library_collection_groups.name)).all(),
      };
    },

    get_title: (database: SqlDatabase, id: string): LibraryTitle | null => list_titles(database, [id])[0] ?? null,

    search_tmdb: async (database: SqlDatabase, query: string, media_type: MediaType | "all"): Promise<SearchResult[]> => {
      const results = await (await tmdb_of(database)).search(query, media_type);
      return results.map((result) => ({ ...result, tracked_id: find_title(database, { media_type: result.media_type, tmdb_id: result.tmdb_id }) }));
    },

    search_titles: (database: SqlDatabase, query: string, media_type: MediaType | "all"): Promise<TitleSearch> => search_everywhere(database, query, media_type),

    // A title known only by its IMDb id keeps the TMDB id found for it, so the lookup happens once.
    lookup_title_details: async (database: SqlDatabase, id: string): Promise<TitleDetails> => {
      const title = require_title(database, id);
      // A title only another catalogue knows has no cast or seasons to look up.
      if (!title.tmdb_id && !title.imdb_id) return { ...start_of(title), name: title.name, year: title.year, overview: title.overview, poster_path: title.poster_path, genres: title.genres, runtime: title.runtime, total_episodes: title.total_episodes, season_counts: {}, cast: [], seasons: [], title };
      const tmdb = await tmdb_of(database);
      const tmdb_id = title.tmdb_id || (await resolve_details(tmdb, title.media_type, "", title.imdb_id)).tmdb_id;
      return { ...(await tmdb.full_details(title.media_type, tmdb_id)), title };
    },

    add_title: async (database: SqlDatabase, media_type: MediaType, tmdb_id: string): Promise<Added> => add_details(database, from_tmdb(await (await tmdb_of(database)).details(media_type, tmdb_id))),

    add_title_by_ids: (database: SqlDatabase, media_type: MediaType, ids: { tmdb_id?: string; imdb_id?: string; other_ids?: OtherIds }): Promise<Added> => add_by_ids(database, media_type, ids),

    // An IMDb link does not say whether it is a movie or a show, so both are asked for; an id matches only one.
    add_title_from_link: async (database: SqlDatabase, link: string): Promise<Added> => {
      const parsed = parse_media_link(link);
      if (!parsed) throw new Error("Not a TMDB or IMDb link, such as https://www.themoviedb.org/movie/693134 or https://www.imdb.com/title/tt15239678/.");
      const tmdb = await tmdb_of(database);
      if ("tmdb_id" in parsed) return add_details(database, from_tmdb(await tmdb.details(parsed.media_type, parsed.tmdb_id)));
      for (const media_type of ["movie", "show"] as const) {
        const tmdb_id = await tmdb.find_by_imdb(parsed.imdb_id, media_type);
        if (tmdb_id) return add_details(database, from_tmdb(await tmdb.details(media_type, tmdb_id)));
      }
      throw new Error(`TMDB has no match for ${parsed.imdb_id}.`);
    },

    lookup_title_sources: (database: SqlDatabase, id: string): Promise<SourceAnswers> => title_sources(database, require_title(database, id)),

    merge_titles: (database: SqlDatabase, ids: string[], keep: string, values: Record<string, unknown>): LibraryTitle => merge_into(database, ids, keep, values),

    remove_title: (database: SqlDatabase, id: string): void => {
      require_title(database, id);
      drizzle_of(database).delete(library_titles).where(eq(library_titles.id, id)).run();
    },

    set_title_status: (database: SqlDatabase, id: string, status: Status): void => {
      if (!is_status(status)) throw new Error(`Unknown status: ${String(status)}.`);
      require_title(database, id);
      drizzle_of(database)
        .update(library_titles)
        .set(status === "watched" ? { status, last_watched: today() } : { status })
        .where(eq(library_titles.id, id))
        .run();
    },

    set_title_ids: (database: SqlDatabase, id: string, ids: { other_ids?: Record<string, string> }): Promise<LibraryTitle> => set_ids(database, id, ids),

    list_folder_title_catalogs: async (database: SqlDatabase): Promise<OtherCatalog[]> =>
      (await catalogs_of(database, true)).filter((catalog) => catalog.source !== "tmdb").map(({ source, label }) => ({ source, label })),

    set_title_notes: (database: SqlDatabase, id: string, notes: string): void => {
      require_title(database, id);
      drizzle_of(database).update(library_titles).set({ notes: notes.trim() }).where(eq(library_titles.id, id)).run();
    },

    set_title_rating: (database: SqlDatabase, id: string, rating: number | null): void => {
      if (rating !== null && !(Number.isFinite(rating) && rating >= 0 && rating <= 10)) throw new Error("A rating is 1 to 10, or none.");
      require_title(database, id);
      drizzle_of(database)
        .update(library_titles)
        .set({ rating: rating ? rating : null })
        .where(eq(library_titles.id, id))
        .run();
    },

    // Marks runs of episodes in one write, such as a whole season; total_episodes, when known, decides "all watched".
    set_episodes_watched: (database: SqlDatabase, id: string, ranges: EpisodeRange[], watched: boolean, total_episodes: number): LibraryTitle => {
      require_title(database, id);
      in_transaction(database, () => {
        if (total_episodes > 0) drizzle_of(database).update(library_titles).set({ total_episodes }).where(eq(library_titles.id, id)).run();
        write_episodes(database, id, episodes_in(ranges), watched);
        if (watched) drizzle_of(database).update(library_titles).set({ last_watched: today() }).where(eq(library_titles.id, id)).run();
        settle_status(database, id);
      });
      return require_title(database, id);
    },

    set_title_collections: (database: SqlDatabase, id: string, collection_ids: string[]): void => {
      require_title(database, id);
      in_transaction(database, () => {
        const db = drizzle_of(database);
        db.delete(library_title_collections).where(eq(library_title_collections.title_id, id)).run();
        for (const collection_id of new Set(collection_ids)) db.insert(library_title_collections).values({ title_id: id, collection_id }).run();
      });
    },

    // Adds a collection, or renames or regroups one; a name already in use, whatever its case, merges the two.
    save_collection: (database: SqlDatabase, collection: { id?: string; name: string; group_id: string | null }): string => {
      const name = collection.name.trim();
      if (!name) throw new Error("A collection needs a name.");
      return in_transaction(database, () => {
        const db = drizzle_of(database);
        const same_name = db
          .select()
          .from(library_collections)
          .all()
          .find((other) => other.name.toLowerCase() === name.toLowerCase() && other.id !== collection.id);
        if (!collection.id) {
          if (same_name) return same_name.id;
          const id = new_id();
          db.insert(library_collections).values({ id, name, group_id: collection.group_id }).run();
          return id;
        }
        if (same_name) {
          const titles = db.select({ title_id: library_title_collections.title_id }).from(library_title_collections).where(eq(library_title_collections.collection_id, collection.id)).all();
          for (const { title_id } of titles) db.insert(library_title_collections).values({ title_id, collection_id: same_name.id }).onConflictDoNothing().run();
          db.delete(library_collections).where(eq(library_collections.id, collection.id)).run();
          return same_name.id;
        }
        db.update(library_collections).set({ name, group_id: collection.group_id }).where(eq(library_collections.id, collection.id)).run();
        return collection.id;
      });
    },

    // Its titles stay; they only lose the collection.
    remove_collection: (database: SqlDatabase, id: string): void => void drizzle_of(database).delete(library_collections).where(eq(library_collections.id, id)).run(),

    save_collection_group: (database: SqlDatabase, group: { id?: string; name: string }): string => {
      const name = group.name.trim();
      if (!name) throw new Error("A group needs a name.");
      const db = drizzle_of(database);
      if (!group.id) return group_named(database, name);
      db.update(library_collection_groups).set({ name }).where(eq(library_collection_groups.id, group.id)).run();
      return group.id;
    },

    // Its collections stay, in no group.
    remove_collection_group: (database: SqlDatabase, id: string): void => void drizzle_of(database).delete(library_collection_groups).where(eq(library_collection_groups.id, id)).run(),

    move_collection_group: (database: SqlDatabase, id: string, step: -1 | 1): void => {
      const db = drizzle_of(database);
      const groups = db.select({ id: library_collection_groups.id }).from(library_collection_groups).orderBy(asc(library_collection_groups.position), asc(library_collection_groups.name)).all();
      const from = groups.findIndex((group) => group.id === id);
      const to = from + step;
      if (from < 0 || to < 0 || to >= groups.length) return;
      [groups[from], groups[to]] = [groups[to]!, groups[from]!];
      in_transaction(database, () => groups.forEach((group, position) => db.update(library_collection_groups).set({ position }).where(eq(library_collection_groups.id, group.id)).run()));
    },

    // Starts fetching every title's metadata again in the background, or answers with the refresh already running.
    refresh_library: (database: SqlDatabase): Background<LibraryRefresh> => {
      const running = refreshes.get(database);
      if (running?.state === "running") return new Background(snapshot_of(running), running_work.get(database)!);
      const refresh: LibraryRefresh = { ...no_refresh, state: "running", started_at: new Date().toISOString() };
      refreshes.set(database, refresh);
      const work = run_refresh(database, refresh);
      running_work.set(database, work);
      return new Background(snapshot_of(refresh), work);
    },

    get_library_refresh: (database: SqlDatabase): LibraryRefresh => snapshot_of(refreshes.get(database) ?? no_refresh),

    export_library_json: (database: SqlDatabase): TransferFile => export_library_json(database),
    export_library_csv: (database: SqlDatabase): Record<string, string> => export_library_csv(database),
    import_library_file: (database: SqlDatabase, input: TransferInput): TransferReport => import_library_file(database, input),
  },
  api: library_api,
});
