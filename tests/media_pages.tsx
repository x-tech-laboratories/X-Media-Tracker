// X-Media-Tracker's page and Settings as the base app draws them, for the view tests.

import { AppView } from "@x-tech-laboratories/x-app/app/web/app_page";
import { SettingsView as BaseSettingsView } from "@x-tech-laboratories/x-app/app/web/settings_page";

import { app_pages } from "../src/web/pages.tsx";

export function App() {
  return <AppView pages={app_pages} />;
}

export function SettingsView() {
  return <BaseSettingsView pages={app_pages} />;
}
