// Starts the page on whichever host it runs: the desktop app, the phone app or a browser.

import "./app.css";
import { render_app } from "@x-tech-laboratories/x-app/app/web/app_page";

import { app } from "../shared/store.ts";
import { pages, plugin_settings, use_chrome } from "./pages.tsx";

// The phone's cover downloads load only on the phone, so a browser never fetches them.
void render_app({
  app,
  pages,
  use_chrome,
  settings_categories: plugin_settings,
  // Keys and tokens for other services, such as TMDB's, can go in a settings export when asked.
  exports_secrets: true,
  phone_services: async () => (await import("./hosts/phone_covers.ts")).start_phone_covers,
});
