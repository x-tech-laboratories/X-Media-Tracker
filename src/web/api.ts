// The page's calls typed with X-Media-Tracker's own, on whichever host the base app started the page, and the host's
// own tables: this computer's Steam files and launchers, reached only in its desktop window.

// ── Imports ──────────────────────────────────────────────────────────────────

import { data_watch, host_table, page_hooks, set_page_api } from "@x-tech-laboratories/x-app/app/web/page";

import type { CoverFileMethods } from "../shared/cover_files.ts";
import type { LauncherMethods, SteamFileMethods } from "../shared/this_computer.ts";
import type { MediaMethods } from "../shared/store.ts";

// ── Api ──────────────────────────────────────────────────────────────────────

export const { calls, page, use_data, use_settings } = page_hooks<MediaMethods>();

export { data_watch, set_page_api };

// The Steam client's files on this computer, or null where the page cannot read them, as in a browser or on a phone.
export const steam_files = () => host_table<SteamFileMethods>("steam_files");

// The game launchers installed on this computer, or null where the page cannot see them.
export const launchers = () => host_table<LauncherMethods>("launchers");

// The kept cover images an export carries, or null where the page has no host keeping them, as on a phone.
export const cover_files = () => host_table<CoverFileMethods>("cover_files");
