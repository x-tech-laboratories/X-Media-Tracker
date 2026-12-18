import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { read_plugin_file } from "@x-tech-laboratories/x-app/plugin_folder";
import { define_plugin } from "@x-tech-laboratories/x-app/plugins";
import { afterEach, describe, expect, it, vi } from "vitest";

import { start_media_server } from "./media_server.ts";
import { import_item } from "../src/shared/library/importing.ts";
import { empty_title } from "../src/shared/library/plugins.ts";
import { app_info } from "../src/shared/plugins/app.ts";
import { use_folder_plugins, type MediaPluginApi } from "../src/shared/plugins/host.ts";
import { bind_methods, open_store } from "../src/shared/store.ts";

// ── Stand-ins ────────────────────────────────────────────────────────────────

// A plugin as one from the plugins folder would be: an importer that writes through the services it is handed.
const shelf_plugin = define_plugin<MediaPluginApi>({
  id: "someone.shelf",
  name: "Shelf",
  version: "1.0.0",
  app: app_info.id,
  start: (context) =>
    context.provide("importer", "shelf", {
      label: "Shelf",
      is_ready: () => true,
      run: async (database) => context.services.import_titles(database, [import_item({ media_type: "movie", name: "Arrival", year: "2016", tmdb_id: "329865", status: "watched", rating: 9 })]),
      imports_automatically: () => false,
    }),
});

// A plugins folder with one plugin whose web side is built.
function plugins_folder(): string {
  const folder = mkdtempSync(join(tmpdir(), "x-media-plugins-"));
  mkdirSync(join(folder, "shelf", "dist"), { recursive: true });
  writeFileSync(join(folder, "shelf", "package.json"), JSON.stringify({ type: "module", "x-plugin": { store: "dist/store.js", web: "dist/web.js" } }));
  writeFileSync(join(folder, "shelf", "dist", "web.js"), "export default { id: 'someone.shelf' };");
  writeFileSync(join(folder, "secret.txt"), "not a plugin's");
  return folder;
}

afterEach(() => use_folder_plugins([]));

// ── Store ────────────────────────────────────────────────────────────────────

describe("a plugin from the plugins folder", () => {
  it("adds its importer to the sources, writes through the services, and stops while off", async () => {
    use_folder_plugins([shelf_plugin]);
    const database = new DatabaseSync(":memory:");
    open_store(database);
    const store = bind_methods(() => database, () => undefined);

    expect(await store.list_sources()).toContainEqual(expect.objectContaining({ id: "shelf", plugin_id: "someone.shelf", label: "Shelf" }));
    expect(await store.run_source_import("shelf")).toEqual({ added: 1, updated: 0 });
    expect(store.list_library().titles).toContainEqual(expect.objectContaining({ name: "Arrival", rating: 9 }));

    store.set_setting("plugins", { "someone.shelf": { enabled: false } });
    expect((await store.list_sources()).map((source) => source.id)).not.toContain("shelf");
  });
});

// ── Files ────────────────────────────────────────────────────────────────────

describe("the plugins folder's files", () => {
  it("lists the web entries and gives each plugin's own files, never one outside its folder, on the desktop", () => {
    const folder = plugins_folder();

    expect(JSON.parse(read_plugin_file(folder, "index.json"))).toEqual({ entries: ["shelf/dist/web.js"], problems: [] });
    expect(read_plugin_file(folder, "shelf/dist/web.js")).toContain("someone.shelf");
    expect(read_plugin_file(folder, "shelf/../secret.txt")).toBe("");
    expect(read_plugin_file(folder, "shelf/missing.js")).toBe("");
  });

  it("are served to a signed-in page by the server", async () => {
    const server = await start_media_server({ plugins_folder: plugins_folder() });
    const app = server.server;
    const token = server.token;

    expect((await app.inject({ method: "GET", url: "/api/plugins/index.json" })).statusCode).toBe(401);
    const index = await app.inject({ method: "GET", url: "/api/plugins/index.json", headers: { authorization: `Bearer ${token}` } });
    expect(index.json()).toEqual({ entries: ["shelf/dist/web.js"], problems: [] });
    await server.stop();
  });
});

// ── Catalogues ───────────────────────────────────────────────────────────────

// A movies and shows catalogue as one from the plugins folder would be: one film it knows TMDB's id for, one it alone knows.
const shelf_titles_plugin = define_plugin<MediaPluginApi>({
  id: "someone.shelf-titles",
  name: "ShelfDB Films",
  version: "1.0.0",
  app: app_info.id,
  start: (context) => {
    const films: Record<string, ReturnType<typeof empty_title>> = {
      "7": { ...empty_title("movie"), other_ids: { shelfdb: "7" }, tmdb_id: "693134", name: "Dune Part Two (ShelfDB)", genres: "Epic", overview: "From ShelfDB." },
      "8": { ...empty_title("movie"), other_ids: { shelfdb: "8" }, name: "A Short Film", year: "2025", poster_path: "https://shelfdb.example/8.jpg", runtime: 12 },
    };
    context.provide("title_catalog", "shelfdb", {
      source: "shelfdb",
      label: "ShelfDB Films",
      missing: "",
      client: null,
      title: async (_media_type, id) => films[id] ?? Promise.reject(new Error("no such film")),
      search: async () => Object.values(films),
    });
  },
});

// TMDB as the store asks it, with one film.
function stub_tmdb(): void {
  vi.stubGlobal("fetch", async (address: string) => {
    const path = new URL(address).pathname;
    if (path === "/3/movie/693134") return Response.json({ id: 693134, title: "Dune: Part Two", release_date: "2024-02-27", poster_path: "/dune.jpg", runtime: 166, imdb_id: "tt15239678" });
    if (path === "/3/search/multi") return Response.json({ results: [{ id: 693134, media_type: "movie", title: "Dune: Part Two" }] });
    return Response.json({ status_message: "Not found." }, { status: 404 });
  });
}

describe("a movies and shows catalogue from the plugins folder", () => {
  afterEach(() => vi.unstubAllGlobals());

  function open_with_shelf_titles() {
    stub_tmdb();
    use_folder_plugins([shelf_titles_plugin]);
    const database = new DatabaseSync(":memory:");
    open_store(database);
    const store = bind_methods(() => database, () => undefined);
    store.set_setting("plugins", { "x-movies.tmdb": { settings: { api_key: "test-k" } } });
    return store;
  }

  it("is searched beside TMDB, the same film found by both joined", async () => {
    const store = open_with_shelf_titles();

    const search = await store.search_titles("dune", "all");

    expect(search.results).toEqual([
      expect.objectContaining({ name: "Dune: Part Two", tmdb_id: "693134", other_ids: { shelfdb: "7" }, sources: ["tmdb", "shelfdb"] }),
      expect.objectContaining({ name: "A Short Film", other_ids: { shelfdb: "8" }, sources: ["shelfdb"] }),
    ]);
    expect(search.labels).toEqual({ tmdb: "TMDB", shelfdb: "ShelfDB Films" });
  });

  it("adds a film by its id there, TMDB's answer winning and its own filling the rest", async () => {
    const store = open_with_shelf_titles();

    expect(await store.add_title_by_ids("movie", { other_ids: { shelfdb: "7" } })).toEqual({ id: "tmdb:movie:693134", name: "Dune: Part Two", existed: false });
    expect(store.get_title("tmdb:movie:693134")).toMatchObject({ other_ids: { shelfdb: "7" }, imdb_id: "tt15239678", runtime: 166, genres: "Epic" });
    expect((await store.lookup_title_sources("tmdb:movie:693134")).answers.map((answer) => answer.label)).toEqual(["TMDB", "ShelfDB Films"]);
  });

  it("tracks a film only it knows by its id there, with its own poster and no cast to look up", async () => {
    const store = open_with_shelf_titles();

    expect(await store.add_title_by_ids("movie", { other_ids: { shelfdb: "8" } })).toEqual({ id: "shelfdb:8", name: "A Short Film", existed: false });
    expect(store.get_title("shelfdb:8")).toMatchObject({ poster_path: "https://shelfdb.example/8.jpg", runtime: 12 });
    expect(await store.lookup_title_details("shelfdb:8")).toMatchObject({ name: "A Short Film", cast: [], seasons: [] });
    expect((await store.add_title_by_ids("movie", { other_ids: { shelfdb: "8" } })).existed).toBe(true);
    await expect(store.add_title_by_ids("movie", { other_ids: { nowhere: "1" } })).rejects.toThrow("No catalogue named nowhere is on.");
  });

  it("refreshes a film only it knows from it, keeping its id", async () => {
    const store = open_with_shelf_titles();
    await store.add_title_by_ids("movie", { other_ids: { shelfdb: "8" } });
    store.merge_titles(["shelfdb:8"], "shelfdb:8", { runtime: 5 });

    store.refresh_library();
    let refresh = store.get_library_refresh();
    while (refresh.state === "running") {
      await new Promise((resolve) => setTimeout(resolve, 1));
      refresh = store.get_library_refresh();
    }

    expect(refresh.report).toMatchObject({ metadata_updated: 1, failed: 0 });
    expect(store.get_title("shelfdb:8")).toMatchObject({ runtime: 12, other_ids: { shelfdb: "8" } });
  });

  it("keeps every merged title's ids from it on the one kept", async () => {
    const store = open_with_shelf_titles();
    await store.add_title_by_ids("movie", { other_ids: { shelfdb: "8" } });
    await store.add_title("movie", "693134");

    const merged = store.merge_titles(["tmdb:movie:693134", "shelfdb:8"], "tmdb:movie:693134", {});

    expect(merged.other_ids).toEqual({ shelfdb: "8" });
    expect(store.get_title("shelfdb:8")).toBeNull();
  });

  it("takes its id typed by hand and asks it about the title, refusing one another title has", async () => {
    const store = open_with_shelf_titles();
    await store.add_title("movie", "693134");
    await store.add_title_by_ids("movie", { other_ids: { shelfdb: "8" } });
    expect(await store.list_folder_title_catalogs()).toEqual([{ source: "shelfdb", label: "ShelfDB Films" }]);

    await expect(store.set_title_ids("tmdb:movie:693134", { other_ids: { shelfdb: "8" } })).rejects.toThrow("A Short Film already has that shelfdb id");
    expect(await store.set_title_ids("tmdb:movie:693134", { other_ids: { shelfdb: "7", tmdb: "1" } })).toMatchObject({ other_ids: { shelfdb: "7" }, genres: "Epic", name: "Dune: Part Two" });
    expect((await store.set_title_ids("tmdb:movie:693134", { other_ids: { shelfdb: "" } })).other_ids).toEqual({});
  });
});
