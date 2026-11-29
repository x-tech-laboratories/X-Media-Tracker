// The daemon's services: the server's, and this computer's own Steam and Lutris, which its window reaches whichever
// daemon it works on, and whose Steam categories are read into the games on their schedule.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { HostContext, HostServices } from "@x-tech-laboratories/x-app/app/services";

import { keep_reading_steam_categories } from "../shared/games/schedule.ts";
import { steam_manifest } from "../shared/games/manifests.ts";
import type { LauncherMethods, SteamFileMethods } from "../shared/this_computer.ts";
import { is_switched_on, plugin_settings } from "../shared/plugins/host.ts";
import { media_services, type MediaServicesOptions } from "../server/services.ts";
import { read_local_lutris_games } from "./lutris.ts";
import { read_local_steam_categories } from "./steam_categories.ts";

// ── Services ─────────────────────────────────────────────────────────────────

export function daemon_services(options: Pick<MediaServicesOptions, "schedules"> = {}): (context: HostContext) => Promise<HostServices> {
  return (context) => {
    // The Steam client's categories of the profile set in Steam's plugin, read from this computer; none while it is off.
    const read_steam_categories = (): string => {
      const database = context.database();
      if (!is_switched_on(database, steam_manifest)) return "";
      return read_local_steam_categories(String(plugin_settings(database, steam_manifest).profile).trim());
    };
    const steam_files: SteamFileMethods = { read_steam_categories };
    const launchers: LauncherMethods = { list_lutris_games: read_local_lutris_games };
    return media_services({
      ...options,
      tables: { steam_files: { methods: steam_files }, launchers: { methods: launchers } },
      more: (methods, announce) => [keep_reading_steam_categories(methods, announce, read_steam_categories)],
    })(context);
  };
}
