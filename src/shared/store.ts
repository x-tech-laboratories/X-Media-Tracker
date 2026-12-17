// X-Media-Tracker as X-App's base app runs it: its name, ports and files, the covers every device keeps, and the
// features, each bringing its tables, calls and settings to the one database every device keeps.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { ApiSpec } from "@x-tech-laboratories/x-app/api_spec";
import { define_app, type AppMethodsOf } from "@x-tech-laboratories/x-app/app/define";

import manifest from "../../package.json" with { type: "json" };
import { plugin_kinds } from "./plugins/app.ts";
import { books_feature, import_books } from "./books/store.ts";
import { cover_files_api } from "./cover_files.ts";
import { referenced_covers } from "./covers.ts";
import { games_feature, import_games_by_title } from "./games/store.ts";
import { default_history_days, history_feature } from "./history/store.ts";
import { apply_import } from "./library/importing.ts";
import { library_feature } from "./library/store.ts";
import type { LauncherMethods, SteamFileMethods } from "./this_computer.ts";
import { know_plugin_services } from "./plugins/host.ts";
import { plugin_settings, settings_descriptions } from "./settings.ts";
import { sources_feature } from "./sources/store.ts";
import { stremio_feature } from "./sources/stremio/store.ts";
import { trakt_feature } from "./sources/trakt/store.ts";

// ── This computer ────────────────────────────────────────────────────────────

// What the desktop's own computer holds, read by its own daemon whichever daemon the window works on.
const steam_files_api: ApiSpec<SteamFileMethods> = {
  read_steam_categories: { description: "Reads the Steam client's library categories file on this computer, or \"\" when Steam is not installed here or its plugin is off.", params: [] },
};

const launchers_api: ApiSpec<LauncherMethods> = {
  list_lutris_games: { description: "Lists the games installed in Lutris on this computer, or none when Lutris is not installed here.", params: [] },
};

// ── App ──────────────────────────────────────────────────────────────────────

export const app = define_app({
  id: "x-media-tracker",
  name: "X-Media-Tracker",
  env_prefix: "X_MEDIA_TRACKER",
  version: manifest.version,
  summary: "Serves X-Media-Tracker as a web app and syncs its devices.",
  // What an AI client reads first about X-Media-Tracker, wherever the MCP endpoint runs.
  instructions: [
    "X-Media-Tracker holds one person's library of movies and TV shows: what they plan to watch, are watching, watched or dropped, their ratings, watched episodes and collections.",
    "Days are local dates such as 2026-11-10; ratings are 1 to 10; a title's id is its strongest id, such as tmdb:693134.",
    "list_library is the place to start; search_tmdb and add_title add new titles.",
  ].join(" "),
  data_name: "library",
  database_file: "media.db",
  backup_prefix: "media",
  ports: { server: 7750, peer: 27751 },
  server_example: "https://media.example.org",
  // Tokens made before X-Media-Tracker ran on X-App start xf_, and keep working.
  token_prefix: "xf",
  history_days: default_history_days,
  // Every game's and book's cover and each title's poster, downloaded once and kept on every device.
  synced_files: { folder: "covers", referenced: referenced_covers },
  settings: plugin_settings,
  // Every source and catalogue is a plugin, shown and added on X-App's Plugins page by these kinds.
  plugin_kinds,
  settings_descriptions,
  setting_key_example: "library.poster_size",
  host_tables: {
    // The kept cover images an export carries, read and kept by the hosts that keep them as files.
    cover_files: { hosts: ["server", "desktop"], api: cover_files_api },
    // Kept to this computer's own window, never reached from the network or MCP.
    steam_files: { hosts: ["desktop"], network: "none", api: steam_files_api },
    launchers: { hosts: ["desktop"], network: "none", api: launchers_api },
  },
  features: [library_feature, books_feature, games_feature, trakt_feature, stremio_feature, sources_feature, history_feature],
});

know_plugin_services({ import_titles: (database, items) => apply_import(database, items), import_books, import_games: import_games_by_title });

// ── Store ────────────────────────────────────────────────────────────────────

export const { features, settings_store, sync_engine, needs_upgrade, open_store, is_read_only } = app;

export const setting_defaults = app.setting_defaults;

// Every call the page can make, as it makes them, without the database.
export type MediaMethods = AppMethodsOf<typeof app>;

export const method_names = app.method_names as (keyof MediaMethods & string)[];

// What every call does and takes, for programs other than the page.
export const media_api = app.api_spec;

// The calls run on the database given; after each write the features catch up, the history records what it touched and
// on_change tells the other pages and devices.
export const bind_methods = app.bind_methods;
