// Starts the desktop app's daemon on the database and socket the window names, with the services it shares with the
// server and the reading of this computer's Steam and Lutris, and ends the process once it stops.

import { run_daemon } from "@x-tech-laboratories/x-app/app/daemon";

import { app } from "../shared/store.ts";
import { daemon_services } from "./services.ts";

await run_daemon(app, process.env, { services: daemon_services() });
