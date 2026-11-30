// The sections of the app in the order the sidebar lists them: Movies & Series, Books and Games, each with its own
// pages folding open under it, its search in the top bar and its own settings, then History.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { AppChrome, AppPage, AppPages } from "@x-tech-laboratories/x-app/app/web/app_page";
import { HistoryView } from "@x-tech-laboratories/x-app/app/web/item_history";
import type { SettingsCategory } from "@x-tech-laboratories/x-app/web/react/layout";

import { BookSearchBar, BooksView, book_settings, books_pages } from "./books/index.tsx";
import { GameSearchBar, GamesView, game_settings, games_pages } from "./games/index.tsx";
import { LibraryView, SearchBar, library_pages, library_settings } from "./library/index.tsx";
import { app } from "../shared/store.ts";
import { page } from "./api.ts";
import type { FeatureSettingsProps } from "./features.tsx";
import { FolderPluginRows } from "./plugins.tsx";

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

// ── Settings ─────────────────────────────────────────────────────────────────

// The plugins installed in the folder of whichever host the page works on; a phone has none.
export function plugin_settings(props: FeatureSettingsProps): SettingsCategory[] {
  const { plugin_base, host, device } = page();
  if (!plugin_base) return [];
  const on_server = host === "web" || (host === "desktop" && !device);
  return [{
    heading: "Plugins",
    sections: [{
      id: "plugins",
      heading: "Plugins",
      hint: `Plugins from the ${on_server ? "plugins folder beside the server's database" : "plugins folder in this app's profile"}. They run with the app's full rights: install only ones you trust.`,
      content: <FolderPluginRows {...props} />,
    }],
  }];
}

// ── App ──────────────────────────────────────────────────────────────────────

// What the base app draws: the pages, each section's search and the plugins under Settings.
export const app_pages = {
  app,
  pages,
  use_chrome,
  settings_categories: plugin_settings,
  // Keys and tokens for other services, such as TMDB's, can go in a settings export when asked.
  exports_secrets: true,
  // The phone's cover downloads load only on the phone, so a browser never fetches them.
  phone_services: async () => (await import("./hosts/phone_covers.ts")).start_phone_covers,
} satisfies AppPages;
