// @vitest-environment jsdom
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import { DatabaseSync } from "node:sqlite";

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Client } from "@x-tech-laboratories/x-app/electron/bridge";
import { is_conflict, type MergeField } from "@x-tech-laboratories/x-app/web/react/merge_grid";

import { bind_methods, open_store, type MediaMethods } from "../src/shared/store.ts";
import { set_page_api } from "../src/web/api.ts";
import { App } from "./media_pages.tsx";
import { combine_lists, fill_empty_choices, type MergeColumn } from "../src/web/merging.tsx";
import { forget_page_plugins } from "../src/web/plugins.tsx";

// ── Page ─────────────────────────────────────────────────────────────────────

// The page's calls answered by a real store on a throwaway database, with the database at hand to make duplicates.
function fake_page() {
  const database = new DatabaseSync(":memory:");
  open_store(database);
  const methods = bind_methods(() => database, () => undefined);
  const calls = Object.fromEntries(Object.entries(methods).map(([name, call]) => [name, async (...args: unknown[]) => (call as (...args: unknown[]) => unknown)(...args)]));
  set_page_api({ host: "desktop", calls: calls as unknown as Client<MediaMethods>, device: null, backups: null, file_src: async () => "", on_change: () => () => undefined });
  return { methods, database };
}

function go(hash: string) {
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

beforeEach(() => {
  // No catalogue answers, so the window works from the tracked copies alone.
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  window.localStorage.clear();
  window.location.hash = "";
});

afterEach(() => {
  cleanup();
  forget_page_plugins();
  vi.unstubAllGlobals();
});

// ── Picking ──────────────────────────────────────────────────────────────────

describe("picking values", () => {
  it("joins lists once whatever their case", () => {
    expect(combine_lists(["Action, Puzzle", "puzzle, Co-op", ""])).toBe("Action, Puzzle, Co-op");
  });

  it("takes a field the preferred column leaves empty from the first column that has it, unless picked", () => {
    const columns: MergeColumn[] = [
      { key: "a", label: "A", tracked: true, values: { imdb: "", name: "Dune" } },
      { key: "b", label: "B", tracked: true, values: { imdb: "tt0001", name: "Dune Two" } },
    ];
    const fields: MergeField<MergeColumn>[] = [
      { id: "imdb", label: "IMDb", value: (column) => column.values.imdb },
      { id: "name", label: "Name", value: (column) => column.values.name },
    ];
    expect(fields.every((field) => is_conflict(field, columns))).toBe(true);

    expect(fill_empty_choices(fields, columns, "a", {}, true)).toEqual({ imdb: { kind: "value", from: "b" } });
    expect(fill_empty_choices(fields, columns, "a", { imdb: { kind: "value", from: "a" } }, true)).toEqual({ imdb: { kind: "value", from: "a" } });
  });

  it("joins lists by default only when asked to", () => {
    const columns: MergeColumn[] = [
      { key: "a", label: "A", tracked: true, values: { genres: "Puzzle" } },
      { key: "b", label: "B", tracked: false, values: { genres: "puzzle video game" } },
    ];
    const fields: MergeField<MergeColumn>[] = [{ id: "genres", label: "Genres", value: (column) => column.values.genres, combine: combine_lists }];

    expect(fill_empty_choices(fields, columns, "a", {}, true)).toEqual({});
    expect(fill_empty_choices(fields, columns, "a", {}, false)).toEqual({ genres: { kind: "value", from: "a" } });
  });
});

// ── Window ───────────────────────────────────────────────────────────────────

describe("merge window", () => {
  it("merges a second copy of a film into the one open, taking what the open one lacks", async () => {
    const { methods, database } = fake_page();
    database.prepare("INSERT INTO library_titles (id, tmdb_id, media_type, name, year, status) VALUES ('tmdb:693134', '693134', 'movie', 'Dune: Part Two', '2024', 'watched')").run();
    database.prepare("INSERT INTO library_titles (id, imdb_id, media_type, name, status, runtime) VALUES ('imdb:tt15239678', 'tt15239678', 'movie', 'Dune: Part Two', 'planned', 166)").run();
    render(<App />);
    go("#/movies/title/tmdb%3A693134");

    fireEvent.click(await screen.findByRole("button", { name: "Merge…" }));
    const copies = (await screen.findByRole("heading", { name: "Other tracked copies" })).closest("section")!;
    fireEvent.click(within(copies).getByRole("button", { name: "Add to merge" }));

    expect(await screen.findByRole("table", { name: "Your tracking of the title" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));

    await waitFor(() => expect(methods.list_library().titles).toHaveLength(1));
    expect(methods.get_title("tmdb:693134")).toMatchObject({ imdb_id: "tt15239678", runtime: 166, status: "watched" });
  });
});
