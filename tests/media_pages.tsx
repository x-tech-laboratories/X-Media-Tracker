// X-Media-Tracker's page and Settings as the base app draws them, for the view tests.

import { act, fireEvent, screen } from "@testing-library/react";
import { AppView } from "@x-tech-laboratories/x-app/app/web/app_page";
import { SettingsView as BaseSettingsView } from "@x-tech-laboratories/x-app/app/web/settings_page";

import { app_pages } from "../src/web/pages.tsx";
import { start_page_plugins } from "../src/web/plugins.tsx";

export function App() {
  return <AppView pages={app_pages} />;
}

export function SettingsView() {
  return <BaseSettingsView pages={app_pages} />;
}

// Opens a plugin's dialog on the Plugins page, its host started as render_app starts it in the app.
export async function open_plugin(name: string): Promise<HTMLElement> {
  await act(async () => void (await start_page_plugins()));
  location.hash = "#/plugins";
  await act(async () => void window.dispatchEvent(new HashChangeEvent("hashchange")));
  fireEvent.click(await screen.findByText(name, { selector: "strong" }));
  return screen.getByRole("dialog", { name });
}
