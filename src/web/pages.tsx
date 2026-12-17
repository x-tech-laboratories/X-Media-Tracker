// The sections of the app in the order the sidebar lists them: Movies & Series, Books and Games, each with its own
// pages folding open under it, its search in the top bar and its own settings, then History.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { AppChrome, AppPage, AppPages } from "@x-tech-laboratories/x-app/app/web/app_page";
import { HistoryView } from "@x-tech-laboratories/x-app/app/web/item_history";

import { BookSearchBar, BooksView, book_settings, books_pages } from "./books/index.tsx";
import { GameSearchBar, GamesView, game_settings, games_pages } from "./games/index.tsx";
import { LibraryView, SearchBar, library_pages, library_settings } from "./library/index.tsx";
import { app } from "../shared/store.ts";
import { page_plugin_host } from "./plugins.tsx";

// ── Pages ────────────────────────────────────────────────────────────────────

export const pages: AppPage[] = [
  { id: "movies", label: "Movies & Series", children: library_pages, view: (parts) => <LibraryView parts={parts} />, settings: library_settings },
  // The routes from before Movies & Series was named so still open it.
  { id: "library", label: "Movies & Series", in_sidebar: false, active_as: "movies", view: (parts) => <LibraryView parts={parts} /> },
  { id: "books", label: "Books", children: books_pages, view: (parts) => <BooksView parts={parts} />, settings: book_settings },
  { id: "games", label: "Games", children: games_pages, view: (parts) => <GamesView parts={parts} />, settings: game_settings },
  { id: "history", label: "History", view: () => <HistoryView subtitle="The latest changes to titles with their episodes and collections, books with their reads and journal, games, collections and follows." /> },
];

// Each section's search in the top bar while it is open.
const searches: Record<string, React.ReactNode> = { movies: <SearchBar />, library: <SearchBar />, books: <BookSearchBar />, games: <GameSearchBar /> };

export function use_chrome(parts: readonly string[]): AppChrome {
  return { tools: searches[parts[0] ?? "movies"] ?? <SearchBar /> };
}

// ── App ──────────────────────────────────────────────────────────────────────

// What the base app draws: the pages, each section's search and the plugins under Settings.
export const app_pages = {
  app,
  pages,
  use_chrome,
  // Every source and catalogue on X-App's Plugins page, each one's sign-in or import in its dialog.
  get plugins() {
    return { host: page_plugin_host(), panel: { slot: "panel" } };
  },
  // Keys and tokens for other services, such as TMDB's, can go in a settings export when asked.
  exports_secrets: true,
  // The phone's cover downloads load only on the phone, so a browser never fetches them.
  phone_services: async () => (await import("./hosts/phone_covers.ts")).start_phone_covers,
} satisfies AppPages;
