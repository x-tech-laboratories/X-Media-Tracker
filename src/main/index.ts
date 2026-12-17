// The desktop app's window: Electron's main process, which shows X-Media-Tracker and leaves the work to this computer's
// daemon or to the X-Media-Tracker server chosen under Settings → Connections.

import * as electron from "electron";
import { run_desktop } from "@x-tech-laboratories/x-app/app/desktop";

import { stremio_scheme } from "../shared/sources/stremio/links.ts";
import { app } from "../shared/store.ts";

run_desktop(app, electron, {
  main_dir: import.meta.dirname,
  // The title page's "Open in Stremio" button opens the installed app.
  external_schemes: [stremio_scheme],
});
