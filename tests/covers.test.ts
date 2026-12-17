import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { folder_file_store } from "@x-tech-laboratories/x-app/node_file_store";
import { hash_bytes } from "@x-tech-laboratories/x-app/sync_files";
import { afterEach, describe, expect, it } from "vitest";

import { custom_cover, fetch_covers, referenced_covers, serves_image, stale_covers } from "../src/shared/covers.ts";
import { open_store } from "../src/shared/store.ts";

let folders: string[] = [];

afterEach(() => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  folders = [];
});

function setup() {
  const database = new DatabaseSync(":memory:");
  open_store(database);
  const folder = mkdtempSync(join(tmpdir(), "x-media-covers-"));
  folders.push(folder);
  const store = folder_file_store(folder);
  const asked: string[] = [];
  const images = new Map<string, string>();
  const fetcher = (async (input: string | URL) => {
    const address = String(input);
    asked.push(address);
    const image = images.get(address);
    return image === undefined ? new Response("gone", { status: 404 }) : new Response(image, { headers: { "content-type": "image/jpeg" } });
  }) as typeof fetch;
  const run = () => fetch_covers({ database: () => database, store, fetch: fetcher });
  const title = (id: string) => database.prepare("SELECT poster_path, cover_file, cover_file_from FROM library_titles WHERE id = ?").get(id) as { poster_path: string; cover_file: string; cover_file_from: string };
  return { database, store, asked, images, run, title };
}

describe("kept covers", () => {
  it("downloads each title's poster once and lists them for sync", async () => {
    const { database, store, asked, images, run, title } = setup();
    images.set("https://image.tmdb.org/t/p/w780/arrival.jpg", "arrival art");
    images.set("https://image.tmdb.org/t/p/w780/dune.jpg", "dune art");
    database.prepare("INSERT INTO library_titles (id, tmdb_id, media_type, name, poster_path) VALUES ('tmdb:329865', '329865', 'movie', 'Arrival', '/arrival.jpg')").run();
    database.prepare("INSERT INTO library_titles (id, tmdb_id, media_type, name, poster_path) VALUES ('tmdb:693134', '693134', 'movie', 'Dune: Part Two', '/dune.jpg')").run();

    expect(await run()).toBe(2);
    const name = await hash_bytes(new TextEncoder().encode("arrival art"));
    expect(title("tmdb:329865")).toMatchObject({ cover_file: name, cover_file_from: "https://image.tmdb.org/t/p/w780/arrival.jpg" });
    expect(new TextDecoder().decode(await store.read(name))).toBe("arrival art");
    expect(referenced_covers(database).sort()).toEqual([name, await hash_bytes(new TextEncoder().encode("dune art"))].sort());

    expect(await run()).toBe(0);
    expect(asked).toHaveLength(2);
  });

  it("takes the image again when the poster changes, and keeps the old one when the new one fails", async () => {
    const { database, images, run, title } = setup();
    images.set("https://image.tmdb.org/t/p/w780/old.jpg", "old art");
    images.set("https://image.tmdb.org/t/p/w780/new.jpg", "new art");
    database.prepare("INSERT INTO library_titles (id, tmdb_id, media_type, name, poster_path) VALUES ('tmdb:329865', '329865', 'movie', 'Arrival', '/old.jpg')").run();
    await run();

    database.prepare("UPDATE library_titles SET poster_path = '/new.jpg'").run();
    await run();
    expect(title("tmdb:329865").cover_file).toBe(await hash_bytes(new TextEncoder().encode("new art")));

    database.prepare("UPDATE library_titles SET poster_path = '/gone.jpg'").run();
    expect(await run()).toBe(0);
    expect(title("tmdb:329865")).toMatchObject({ cover_file: await hash_bytes(new TextEncoder().encode("new art")), cover_file_from: "https://image.tmdb.org/t/p/w780/new.jpg" });
  });

  it("tells an image, or bytes of no stated kind, from a missing image or a page", async () => {
    const answering = (response: Response) => (async () => response) as unknown as typeof fetch;
    expect(await serves_image("https://example.org/a.jpg", answering(new Response("art", { headers: { "content-type": "image/jpeg" } })))).toBe(true);
    expect(await serves_image("https://example.org/a.jpg", answering(new Response("art", { headers: { "content-type": "application/octet-stream" } })))).toBe(true);
    expect(await serves_image("https://example.org/a.jpg", answering(new Response("gone", { status: 404 })))).toBe(false);
    expect(await serves_image("https://example.org/a.jpg", answering(new Response("<html>", { headers: { "content-type": "text/html" } })))).toBe(false);
  });

  it("leaves a cover set by hand alone", async () => {
    const { database, asked, run } = setup();
    database.prepare("INSERT INTO library_titles (id, media_type, name, poster_path, cover_file, cover_file_from) VALUES ('title:mine/2026', 'movie', 'Mine', 'https://example.org/mine.jpg', 'abc', ?)").run(custom_cover);

    expect(stale_covers(database)).toEqual([]);
    await run();
    expect(asked).toEqual([]);
  });

  it("takes a title's poster at the kept size, and again when that size changes", async () => {
    const { database, asked, images, run } = setup();
    images.set("https://image.tmdb.org/t/p/w780/arrival.jpg", "w780 poster");
    images.set("https://image.tmdb.org/t/p/original/arrival.jpg", "original poster");
    database.prepare("INSERT INTO library_titles (id, tmdb_id, media_type, name, poster_path) VALUES ('tmdb:329865', '329865', 'movie', 'Arrival', '/arrival.jpg')").run();

    await run();
    database.prepare("INSERT INTO settings (key, value) VALUES ('library.saved_poster_size', '\"original\"')").run();
    await run();

    expect(asked).toEqual(["https://image.tmdb.org/t/p/w780/arrival.jpg", "https://image.tmdb.org/t/p/original/arrival.jpg"]);
    expect(database.prepare("SELECT cover_file FROM library_titles").get()).toEqual({ cover_file: await hash_bytes(new TextEncoder().encode("original poster")) });
  });
});
