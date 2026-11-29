// Starts the X-Media-Tracker web server on the database the config names, with the services it shares with the daemon.

import { run_server } from "@x-tech-laboratories/x-app/app/server";

import { app } from "../shared/store.ts";
import { media_services } from "./services.ts";

await run_server(app, { web_folder: new URL("../../out/web", import.meta.url), services: media_services() });
