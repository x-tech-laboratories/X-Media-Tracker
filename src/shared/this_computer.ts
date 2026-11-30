// What the desktop's own computer holds, read by its own daemon whichever daemon the window works on: the Steam
// client's files and the game launchers installed on it.

import type { LutrisGame } from "./games/launch.ts";

export interface SteamFileMethods {
  // The library categories file, or "" when Steam is not installed here or its plugin is off.
  read_steam_categories: () => string;
}

export interface LauncherMethods {
  // The games installed in Lutris, or none when Lutris is not installed here.
  list_lutris_games: () => LutrisGame[];
}
