// The page's calls typed with X-Media-Tracker's own, on whichever host the base app started the page, and the host's
// own table of kept cover files.

// ── Imports ──────────────────────────────────────────────────────────────────

import { data_watch, host_table, page_hooks, set_page_api } from "@x-tech-laboratories/x-app/app/web/page";

import type { CoverFileMethods } from "../shared/cover_files.ts";
import type { MediaMethods } from "../shared/store.ts";

// ── Api ──────────────────────────────────────────────────────────────────────

export const { calls, page, use_data, use_settings } = page_hooks<MediaMethods>();

export { data_watch, set_page_api };

// The kept cover images an export carries, or null where the page has no host keeping them, as on a phone.
export const cover_files = () => host_table<CoverFileMethods>("cover_files");
