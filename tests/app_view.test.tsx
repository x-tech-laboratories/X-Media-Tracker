// @vitest-environment jsdom
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import { DatabaseSync } from "node:sqlite";

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Client } from "@x-tech-laboratories/x-app/electron/bridge";

import { bind_methods, open_store, type MediaMethods } from "../src/shared/store.ts";
import { set_page_api } from "../src/web/api.ts";
import { App } from "./media_pages.tsx";
import { forget_page_plugins } from "../src/web/plugins.tsx";
import { seed_library } from "./library_sample.ts";

// The page's calls answered by a real store on a throwaway database, as the desktop app would, which needs no sign-in.
function fake_page(seed: (database: DatabaseSync) => void = () => undefined): MediaMethods {
  const database = new DatabaseSync(":memory:");
  open_store(database);
  seed(database);
  const methods = bind_methods(() => database, () => undefined);
  const calls = Object.fromEntries(Object.entries(methods).map(([name, call]) => [name, async (...args: unknown[]) => (call as (...args: unknown[]) => unknown)(...args)]));
  set_page_api({ host: "desktop", calls: calls as unknown as Client<MediaMethods>, device: null, backups: null, file_src: async () => "", on_change: () => () => undefined });
  return methods;
}

function go(hash: string) {
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 10, 12, 0));
  window.localStorage.clear();
  window.location.hash = "";
});

afterEach(() => {
  cleanup();
  forget_page_plugins();
  vi.useRealTimers();
});

describe("sidebar", () => {
  it("opens on the Library, lists each section's pages under it and History after, and marks the one shown", async () => {
    fake_page();
    render(<App />);

    expect(await screen.findByRole("heading", { level: 1, name: "Library" })).toBeTruthy();
    const tree = screen.getByRole("tree", { name: "Main" });
    const sections = within(tree).getAllByRole("treeitem").filter((item) => item.getAttribute("aria-level") === "1");
    expect(sections.map((item) => item.querySelector(".tree-label")!.textContent)).toEqual(["Movies & Series", "Books", "Games", "History"]);
    const books = sections[1]!;
    expect(within(books).getAllByRole("treeitem").map((item) => item.textContent)).toEqual(["Library", "Upcoming", "Goals & stats"]);
    expect(sections[0]!.getAttribute("aria-selected")).toBe("true");

    go("#/books/upcoming");
    expect(await screen.findByRole("heading", { level: 1, name: "Upcoming" })).toBeTruthy();
    expect(within(books).getAllByRole("treeitem")[1]!.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByLabelText("Search your books and the catalogues, or paste a link or ISBN")).toBeTruthy();

    go("#/library");
    expect(await screen.findByRole("heading", { level: 1, name: "Library" })).toBeTruthy();
    expect(sections[0]!.getAttribute("aria-selected")).toBe("true");

    go("#/history");
    expect(await screen.findByRole("heading", { level: 1, name: "History" })).toBeTruthy();
    expect(sections[3]!.getAttribute("aria-selected")).toBe("true");
  });
});

describe("search", () => {
  it("opens the results from the top bar and shows the library's matches", async () => {
    fake_page(seed_library);
    render(<App />);

    const box = await screen.findByLabelText("Search your library and the catalogues, or paste a link");
    fireEvent.change(box, { target: { value: "dune" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(window.location.hash).toBe("#/movies/search/dune");
    go("#/movies/search/dune");

    expect(await screen.findByRole("heading", { level: 1, name: "Search" })).toBeTruthy();
    const mine = screen.getByRole("heading", { name: "In your library" }).closest("section")!;
    expect(within(mine).getByRole("link", { name: "Dune: Part Two" })).toBeTruthy();
    expect(within(mine).queryByRole("link", { name: "Severance" })).toBeNull();
    expect(screen.getByRole("heading", { name: "From the catalogues" })).toBeTruthy();
  });
});

describe("library page", () => {
  it("shows every title and narrows by type and collection, each choice counting what it would leave", async () => {
    fake_page((database) => seed_library(database, { groups: true }));
    render(<App />);

    expect(await screen.findByText("3 of 3 titles")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Severance" })).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: "TV (2)" }));
    expect(await screen.findByText("2 of 3 titles")).toBeTruthy();
    const mood = screen.getByLabelText("Mood") as HTMLSelectElement;
    expect([...mood.options].map((option) => option.text)).toEqual(["Any mood (2)", "None (1)", "Comfort (1)"]);

    fireEvent.change(mood, { target: { value: "none" } });
    expect(await screen.findByText("1 of 3 titles")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Breaking Bad" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Severance" })).toBeNull();
  });
});

describe("library table", () => {
  it("shows the titles as table rows once Table is picked, and keeps the choice", async () => {
    fake_page(seed_library);
    render(<App />);

    fireEvent.click(await screen.findByRole("radio", { name: "Table" }));
    const table = await screen.findByRole("table", { name: "Titles" });
    const row = within(table).getAllByRole("row").find((each) => each.textContent?.includes("Severance"))!;
    expect(row.textContent).toContain("Watching");
    expect(row.textContent).toContain("10/19");
    expect(within(row).getByRole("link", { name: "Severance" }).getAttribute("href")).toBe("#/movies/title/tmdb%3A95396");
    expect(window.localStorage.getItem("x-media-tracker-library-layout")).toContain("table");
  });
});

describe("title page", () => {
  it("shows a title's status and rating and changes its status", async () => {
    const store = fake_page(seed_library);
    render(<App />);
    go("#/movies/title/tmdb%3A693134");

    expect(await screen.findByRole("heading", { level: 1, name: "Dune: Part Two" })).toBeTruthy();
    const status = screen.getByRole("radiogroup", { name: "Status" });
    expect(within(status).getByRole("radio", { name: "Watched" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(status).getByRole("radio", { name: "Dropped" }));
    await waitFor(() => expect(store.get_title("tmdb:693134")!.status).toBe("dropped"));
  });
});

describe("importing in settings", () => {
  it("opens each source's own dialog, with its panel only while it is on", async () => {
    const store = fake_page();
    render(<App />);
    go("#/settings");

    fireEvent.click(await screen.findByRole("button", { name: "Open Stremio" }));
    const stremio = screen.getByRole("dialog", { name: "Stremio" });
    expect(await within(stremio).findByRole("button", { name: "Sign in to Stremio" })).toHaveProperty("disabled", true);
    expect(within(stremio).getByLabelText(/Stremio Web address/)).toBeTruthy();
    expect(within(stremio).queryByRole("button", { name: "Save Trakt app" })).toBeNull();

    cleanup();
    forget_page_plugins();
    store.set_setting("plugins", { "x-media-tracker.trakt": { enabled: false } });
    render(<App />);
    go("#/settings");
    fireEvent.click(await screen.findByRole("button", { name: "Open Trakt" }));
    const trakt = screen.getByRole("dialog", { name: "Trakt" });
    expect(within(trakt).getByText("Turn Trakt on to use it.")).toBeTruthy();
    expect(within(trakt).queryByRole("button", { name: "Save Trakt app" })).toBeNull();
  });

  it("saves the Trakt app and offers to sign in once there is a Client ID", async () => {
    const store = fake_page();
    render(<App />);
    go("#/settings");

    fireEvent.click(await screen.findByRole("button", { name: "Open Trakt" }));
    fireEvent.change(await screen.findByLabelText(/Client ID/), { target: { value: "client-id" } });
    fireEvent.change(screen.getByLabelText(/Client Secret/), { target: { value: "client-secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Trakt app" }));

    expect(await screen.findByRole("button", { name: "Sign in to Trakt" })).toBeTruthy();
    expect(store.get_trakt_status()).toMatchObject({ client_id: "client-id", has_client_secret: true });
  });
});

describe("history page", () => {
  it("lists the latest changes and brings a removed title back", async () => {
    const store = fake_page(seed_library);
    store.remove_title("tmdb:693134");
    render(<App />);
    go("#/history");

    const row = (await screen.findAllByRole("row")).find((each) => each.textContent?.includes("Deleted"))!;
    expect(row.textContent).toContain("Dune: Part Two");
    fireEvent.click(within(row).getByRole("button", { name: "Bring back" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Bring back" }));
    await waitFor(() => expect(store.get_title("tmdb:693134")?.name).toBe("Dune: Part Two"));
  });
});
