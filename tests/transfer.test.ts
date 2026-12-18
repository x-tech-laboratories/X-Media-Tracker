import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { cover_file_methods, to_base64 } from "../src/shared/cover_files.ts";
import { bind_methods, open_store } from "../src/shared/store.ts";
import { is_blank, meet_row, read_transfer, transfer_csv, type TransferTable } from "../src/shared/transfer.ts";
import { seed_library } from "./library_sample.ts";

// ── Helpers ──────────────────────────────────────────────────────────────────

function store() {
  const database = new DatabaseSync(":memory:");
  open_store(database);
  return { database, methods: bind_methods(() => database, () => undefined) };
}

// ── Files ────────────────────────────────────────────────────────────────────

describe("transfer files", () => {
  const tables: TransferTable[] = [{ name: "things", required: true, columns: { id: "text", count: "number", rating: "nullable_number", done: "boolean" } }];

  it("writes a CSV file per table and reads each cell back as its column's type", () => {
    const files = transfer_csv(tables, { things: [{ id: "a, b", count: 3, rating: null, done: true, other: "left out" }] });
    expect(files).toEqual({ "things.csv": 'id,count,rating,done\r\n"a, b",3,,1\r\n' });
    expect(read_transfer("movies", tables, { csv: { "export/Things.csv": files["things.csv"]! } })).toEqual({ things: [{ id: "a, b", count: 3, rating: null, done: true }] });
  });

  it("leaves out a column the file does not have, so it changes nothing", () => {
    expect(read_transfer("movies", tables, { csv: { "things.csv": "id\r\nx\r\n" } })).toEqual({ things: [{ id: "x" }] });
  });

  it("refuses another kind's export, a missing table and a value of the wrong type", () => {
    const file = { app: "x-movies", kind: "books", version: 1, tables: { things: [] } };
    expect(() => read_transfer("movies", tables, { json: file })).toThrow("That file is an export of books, not of movies.");
    expect(() => read_transfer("movies", tables, { json: "{" })).toThrow("That file is not JSON.");
    expect(() => read_transfer("movies", tables, { json: { tables: {} } })).toThrow("not an X-Movies export");
    expect(() => read_transfer("movies", tables, { json: { ...file, kind: "movies", tables: {} } })).toThrow("The file has no things.");
    expect(() => read_transfer("movies", tables, { csv: {} })).toThrow("No things.csv among the files.");
    expect(() => read_transfer("movies", tables, { json: { ...file, kind: "movies", tables: { things: [{ count: "3" }] } } })).toThrow("things 1's count must be a number.");
    expect(() => read_transfer("movies", tables, { csv: { "things.csv": "count\r\nlots\r\n" } })).toThrow("Row 2 of things.csv: count must be a number.");
  });

  it("fills what the tracked item lacks and calls a different value of the user's own a conflict", () => {
    expect(is_blank("[]")).toBe(true);
    expect(meet_row({ notes: "", genres: "Drama", rating: 7 }, { notes: "Loved it", genres: "Crime", rating: 7 }, ["rating", "notes"])).toEqual({ fill: { notes: "Loved it" }, conflict: false });
    expect(meet_row({ rating: 7 }, { rating: 9 }, ["rating"])).toEqual({ fill: {}, conflict: true });
    expect(meet_row({ rating: 7 }, { rating: null }, ["rating"])).toEqual({ fill: {}, conflict: false });
  });
});

// ── Movies & Series ──────────────────────────────────────────────────────────

describe("Movies & Series files", () => {
  it("carries the whole library into an empty one, through JSON and through CSV", () => {
    const from = store();
    seed_library(from.database, { groups: true });
    const json = from.methods.export_library_json();
    const csv = from.methods.export_library_csv();
    expect(Object.keys(csv)).toEqual(["titles.csv", "episodes.csv", "collection_groups.csv", "collections.csv", "title_collections.csv", "covers.csv"]);

    for (const input of [{ json: JSON.parse(JSON.stringify(json)) }, { csv }]) {
      const to = store();
      expect(to.methods.import_library_file(input)).toEqual({ added: 3, updated: 0, unchanged: 0, conflicts: [] });
      const library = to.methods.list_library();
      const severance = library.titles.find((title) => title.id === "tmdb:95396")!;
      expect(severance.watched_episodes).toBe("s01e01-e09,s02e01");
      expect(severance.collection_ids.map((id) => library.collections.find((collection) => collection.id === id)!.name).sort()).toEqual(["Apple", "Comfort"]);
      expect(library.collections.find((collection) => collection.name === "Dune")!.group_id).toBe(library.groups.find((group) => group.name === "Franchise")!.id);
      expect(library.titles.find((title) => title.id === "tmdb:693134")).toMatchObject({ rating: 9, status: "watched", imdb_id: "tt15239678" });
    }
  });

  it("carries a title known only by another catalogue's id, and finds it by that id coming back", () => {
    const from = store();
    from.database.exec(`INSERT INTO library_titles (id, media_type, name, other_ids) VALUES ('shelfdb:8', 'movie', 'A Short Film', '{"shelfdb":"8"}')`);
    const to = store();

    expect(to.methods.import_library_file({ csv: from.methods.export_library_csv() })).toMatchObject({ added: 1 });
    expect(to.methods.get_title("shelfdb:8")).toMatchObject({ other_ids: { shelfdb: "8" } });
    expect(to.methods.import_library_file({ json: from.methods.export_library_json() })).toMatchObject({ added: 0, unchanged: 1 });
  });

  it("changes nothing when the library's own export comes back", () => {
    const { methods, database } = store();
    seed_library(database);
    expect(methods.import_library_file({ json: methods.export_library_json() })).toEqual({ added: 0, updated: 0, unchanged: 3, conflicts: [] });
  });

  it("matches a title by any id, adds its episodes and fills its blanks, and offers a different rating to settle", () => {
    const { methods, database } = store();
    seed_library(database);
    const titles = [
      { id: "tmdb:95396", tmdb_id: "95396", imdb_id: "tt11280740", media_type: "show", name: "Severance", status: "watching", notes: "Season 2!", rating: null },
      { id: "imdb:tt15239678", tmdb_id: "", imdb_id: "tt15239678", media_type: "movie", name: "Dune: Part Two", status: "watched", rating: 7 },
    ];
    const episodes = [{ title_id: "tmdb:95396", season: 2, episode: 2, watched_at: "2026-11-01" }];
    const report = methods.import_library_file({ json: { app: "x-movies", kind: "movies", version: 1, tables: { titles, episodes } } });

    expect(report).toMatchObject({ added: 0, updated: 1, unchanged: 1 });
    expect(report.conflicts).toEqual([{ id: "tmdb:693134", name: "Dune: Part Two", values: { tmdb_id: "", imdb_id: "tt15239678", media_type: "movie", name: "Dune: Part Two", status: "watched", rating: 7 } }]);
    const severance = methods.get_title("tmdb:95396")!;
    expect(severance).toMatchObject({ imdb_id: "tt11280740", notes: "Season 2!", watched_episodes: "s01e01-e09,s02e01-e02" });
    expect(methods.get_title("tmdb:693134")!.rating).toBe(9);

    methods.merge_titles(["tmdb:693134"], "tmdb:693134", { rating: 7 });
    expect(methods.get_title("tmdb:693134")!.rating).toBe(7);
  });

  it("reads an X-Media-Tracker movies export, for the move into X-Movies", () => {
    const { methods } = store();
    const titles = [{ id: "tmdb:95396", tmdb_id: "95396", imdb_id: "", media_type: "show", name: "Severance", status: "watching", rating: null }];
    expect(methods.import_library_file({ json: { app: "x-media-tracker", kind: "movies", version: 1, tables: { titles } } })).toMatchObject({ added: 1 });
    expect(methods.get_title("tmdb:95396")!.name).toBe("Severance");
  });

  it("keeps a movie and a show that share a TMDB number apart", () => {
    const { methods } = store();
    const titles = [
      { id: "imdb:tt1641384", tmdb_id: "33217", imdb_id: "tt1641384", media_type: "show", name: "Young Justice", status: "watching" },
      { id: "imdb:tt1196141", tmdb_id: "33217", imdb_id: "tt1196141", media_type: "movie", name: "Diary of a Wimpy Kid", status: "planned" },
    ];
    expect(methods.import_library_file({ json: { app: "x-media-tracker", kind: "movies", version: 1, tables: { titles } } })).toMatchObject({ added: 2, conflicts: [] });
    expect(methods.list_library().titles.map((title) => title.name).sort()).toEqual(["Diary of a Wimpy Kid", "Young Justice"]);
  });

  it("refuses a title with no name or kind before writing anything", () => {
    const { methods } = store();
    const titles = [{ id: "tmdb:1", tmdb_id: "1", media_type: "movie", name: "One" }, { id: "tmdb:2", tmdb_id: "2", media_type: "movie", name: "" }];
    expect(() => methods.import_library_file({ json: { app: "x-movies", kind: "movies", version: 1, tables: { titles } } })).toThrow("Title 2 has no name.");
    expect(() => methods.import_library_file({ csv: { "titles.csv": "id,name,media_type\r\nx,X,book\r\n" } })).toThrow("X is neither a movie nor a show.");
    expect(methods.list_library().titles).toEqual([]);
  });
});

// ── Settings ─────────────────────────────────────────────────────────────────

describe("Settings files", () => {
  it("leaves out keys and tokens unless asked, and an import keeps the keys the file leaves out", () => {
    const from = store();
    from.methods.set_setting("library.poster_size", "w342");
    from.methods.set_setting("library.tmdb_api_key", "not-a-real-key");
    expect(from.methods.export_settings(false).settings).toEqual({ "library.poster_size": "w342" });
    expect(from.methods.export_settings(true).settings).toMatchObject({ "library.tmdb_api_key": "not-a-real-key" });

    const to = store();
    to.methods.set_setting("library.tmdb_api_key", "this-device-key");
    to.methods.set_setting("library.poster_size", "w342");
    expect(to.methods.import_settings(JSON.stringify(from.methods.export_settings(false)))).toEqual({ changed: 0, unchanged: 1 });
    expect(to.methods.export_settings(true).settings["library.tmdb_api_key"]).toBe("this-device-key");
    expect(to.methods.import_settings(from.methods.export_settings(true))).toEqual({ changed: 1, unchanged: 1 });
    expect(() => to.methods.import_settings(from.methods.export_library_json())).toThrow("That file holds no settings.");
  });
});

// ── Covers ───────────────────────────────────────────────────────────────────

function memory_files() {
  const files = new Map<string, Uint8Array>();
  return { files, store: { read: async (name: string) => files.get(name), write: async (name: string, bytes: Uint8Array) => void files.set(name, bytes), has: async (name: string) => files.has(name) } };
}

const poster = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
const poster_name = createHash("sha256").update(poster).digest("hex");

describe("Cover files", () => {
  it("keeps only images whose bytes match their name, and reads them back by name", async () => {
    const { files, store } = memory_files();
    const covers = cover_file_methods(store);

    expect(await covers.keep_cover_files({ [poster_name]: to_base64(poster), ["0".repeat(64)]: to_base64(poster), "not a name": to_base64(poster) })).toEqual([poster_name]);
    expect([...files.keys()]).toEqual([poster_name]);
    expect(await covers.read_cover_files([poster_name, "1".repeat(64)])).toEqual({ [poster_name]: to_base64(poster) });
  });

  it("keeps an item's cover only when the file carries its image, and otherwise downloads it again", () => {
    const from = store();
    seed_library(from.database);
    from.database.exec(`UPDATE library_titles SET cover_file = '${poster_name}', cover_file_from = 'https://image.tmdb.org/t/p/w500/dune.jpg' WHERE id = 'tmdb:693134'`);
    const file = from.methods.export_library_json();
    expect(file.tables.titles!.find((title) => title.id === "tmdb:693134")).toMatchObject({ cover_file: poster_name });

    const carried = store();
    carried.methods.import_library_file({ json: { ...file, tables: { ...file.tables, covers: [{ name: poster_name }] } } });
    expect(carried.methods.get_title("tmdb:693134")).toMatchObject({ cover_file: poster_name, cover_file_from: "https://image.tmdb.org/t/p/w500/dune.jpg" });

    const left_behind = store();
    left_behind.methods.import_library_file({ json: file });
    expect(left_behind.methods.get_title("tmdb:693134")).toMatchObject({ cover_file: "", cover_file_from: "" });
  });
});
