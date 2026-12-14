// @vitest-environment jsdom
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import { DatabaseSync } from "node:sqlite";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Client } from "@x-tech-laboratories/x-app/electron/bridge";
import { Dialogs } from "@x-tech-laboratories/x-app/web/react/dialog";
import { zip_text_files } from "@x-tech-laboratories/x-app/zip";

import { cover_file_methods, from_base64, to_base64 } from "../src/shared/cover_files.ts";
import { bind_methods, open_store, type MediaMethods } from "../src/shared/store.ts";
import { set_page_api } from "../src/web/api.ts";
import { SettingsView } from "./media_pages.tsx";
import { forget_page_plugins } from "../src/web/plugins.tsx";
import { transfer_input } from "../src/web/transfer.tsx";
import { seed_library } from "./library_sample.ts";

// ── Page ─────────────────────────────────────────────────────────────────────

// The page's calls answered by a real store on a throwaway database.
function fake_page(tables?: Record<string, unknown>) {
  const database = new DatabaseSync(":memory:");
  open_store(database);
  const methods = bind_methods(() => database, () => undefined);
  const calls = Object.fromEntries(Object.entries(methods).map(([name, call]) => [name, async (...args: unknown[]) => (call as (...args: unknown[]) => unknown)(...args)]));
  set_page_api({ host: "desktop", calls: calls as unknown as Client<MediaMethods>, device: null, backups: null, file_src: async () => "", on_change: () => () => undefined, ...(tables ? { tables: tables as never } : {}) });
  return { methods, database };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  forget_page_plugins();
  vi.unstubAllGlobals();
});

// ── Files ────────────────────────────────────────────────────────────────────

describe("picked files", () => {
  it("reads one JSON export, a CSV zip, or CSV files picked together", async () => {
    expect(await transfer_input([new File(['{"app":"x-media-tracker"}'], "movies.json")])).toEqual({ json: '{"app":"x-media-tracker"}' });

    const zip = zip_text_files({ "titles.csv": "id\r\n", "read me.txt": "left out" });
    expect(await transfer_input([new File([zip as Uint8Array<ArrayBuffer>], "movies.zip")])).toEqual({ csv: { "titles.csv": "id\r\n" } });
    expect(await transfer_input([new File(["id\r\n"], "titles.csv"), new File(["title_id\r\n"], "episodes.csv")])).toEqual({ csv: { "titles.csv": "id\r\n", "episodes.csv": "title_id\r\n" } });
    await expect(transfer_input([new File(["{}"], "a.json"), new File([""], "titles.csv")])).rejects.toThrow("Pick a JSON export on its own.");
  });
});

// ── Settling ─────────────────────────────────────────────────────────────────

describe("importing in Settings", () => {
  it("opens the merge window for a title the file rates otherwise and saves the file's rating", async () => {
    const { methods, database } = fake_page();
    seed_library(database);
    const file = methods.export_library_json();
    file.tables.titles = file.tables.titles!.map((title) => (title.id === "tmdb:693134" ? { ...title, rating: 7 } : title));
    render(
      <>
        <SettingsView />
        <Dialogs />
      </>,
    );

    fireEvent.change(await screen.findByLabelText("movies export file"), { target: { files: [new File([JSON.stringify(file)], "movies.json")] } });

    expect(await screen.findByText("Settle Dune: Part Two from the file (1 of 1)")).toBeTruthy();
    expect(screen.getAllByText("From the file").length).toBeGreaterThan(0);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(methods.get_title("tmdb:693134")!.rating).toBe(7));
  });

  it("leaves a title as it was when its conflict is skipped", async () => {
    const { methods, database } = fake_page();
    seed_library(database);
    const file = methods.export_library_json();
    file.tables.titles = file.tables.titles!.map((title) => ({ ...title, notes: `Notes on ${String(title.name)}`, rating: 5 }));
    database.exec("UPDATE library_titles SET notes = 'Mine'");
    render(
      <>
        <SettingsView />
        <Dialogs />
      </>,
    );

    fireEvent.change(await screen.findByLabelText("movies export file"), { target: { files: [new File([JSON.stringify(file)], "movies.json")] } });
    expect(await screen.findByText(/from the file \(1 of 3\)/)).toBeTruthy();
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Skip" }));
    expect(await screen.findByText(/from the file \(2 of 3\)/)).toBeTruthy();
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Skip the rest" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(methods.list_library().titles.map((title) => title.notes)).toEqual(["Mine", "Mine", "Mine"]);
  });
});

// ── Covers ───────────────────────────────────────────────────────────────────

describe("cover images in a file", () => {
  // A host keeping its files in memory, as the server or the desktop daemon keeps them in a folder.
  function host_files() {
    const files = new Map<string, Uint8Array>();
    const methods = cover_file_methods({ read: async (name) => files.get(name), write: async (name, bytes) => void files.set(name, bytes), has: async (name) => files.has(name) });
    return { files, methods };
  }

  async function sha256(bytes: Uint8Array): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  it("keeps the images a file carries on the host, so each title keeps its cover", async () => {
    const poster = new Uint8Array([137, 80, 78, 71, 9, 9]);
    const name = await sha256(poster);
    const from = fake_page();
    seed_library(from.database);
    from.database.exec(`UPDATE library_titles SET cover_file = '${name}', cover_file_from = 'https://image.tmdb.org/t/p/w500/dune.jpg' WHERE id = 'tmdb:693134'`);
    const file = from.methods.export_library_json();
    file.tables.covers = [{ name, data: to_base64(poster) }];

    const host = host_files();
    const { methods } = fake_page({ cover_files: host.methods });
    render(<SettingsView />);
    fireEvent.change(await screen.findByLabelText("movies export file"), { target: { files: [new File([JSON.stringify(file)], "movies.json")] } });

    await waitFor(() => expect(methods.get_title("tmdb:693134")?.cover_file).toBe(name));
    expect(host.files.get(name)).toEqual(poster);
  });

  it("puts each kept cover's image in a JSON export", async () => {
    const poster = new Uint8Array([71, 73, 70, 56, 1]);
    const host = host_files();
    const name = (await host.methods.keep_cover_files({ [await sha256(poster)]: to_base64(poster) }))[0]!;
    const { database } = fake_page({ cover_files: host.methods });
    seed_library(database);
    database.exec(`UPDATE library_titles SET cover_file = '${name}' WHERE id = 'tmdb:693134'`);
    const saved: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), "blob:export"), revokeObjectURL: () => undefined }));
    render(<SettingsView />);

    const input = await screen.findByLabelText("movies export file");
    const section = input.closest("section") ?? document.body;
    fireEvent.click(within(section as HTMLElement).getByRole("button", { name: "Export JSON" }));

    await waitFor(() => expect(saved).toHaveLength(1));
    const exported = JSON.parse(await saved[0]!.text()) as { tables: { covers: { name: string; data: string }[] } };
    expect(exported.tables.covers).toEqual([{ name, data: to_base64(poster) }]);
    expect(from_base64(exported.tables.covers[0]!.data)).toEqual(poster);
  });
});
