// The desktop app's window: Electron's main process, which shows X-Media-Tracker and leaves the work to this computer's
// daemon or to the X-Media-Tracker server chosen under Settings → Connections.

import * as electron from "electron";
import { run_desktop } from "@x-tech-laboratories/x-app/app/desktop";

import { launcher_schemes } from "../shared/games/launch.ts";
import { stremio_scheme } from "../shared/sources/stremio/links.ts";
import { app } from "../shared/store.ts";

run_desktop(app, electron, {
  main_dir: import.meta.dirname,
  // The title page's "Open in Stremio" button and a game page's launch buttons open the installed apps.
  external_schemes: [stremio_scheme, ...launcher_schemes],
});
