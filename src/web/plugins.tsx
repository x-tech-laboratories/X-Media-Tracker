// The page's side of the plugins: each one's panel, which X-App's Plugins page draws in its dialog, and the parts
// sources add elsewhere, such as Stremio's links on each title's page. On or off and each plugin's settings are the
// same synced records the store's side reads, so a plugin turned off on the Plugins page stops everywhere.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useEffect, useState, type ComponentType } from "react";
import { create_plugin_host, define_plugin, type PluginHost, type PluginManifest, type PluginRecords } from "@x-tech-laboratories/x-app/plugins";

import { calls } from "./api.ts";
import { LibraryThingPanel, StoryGraphPanel } from "./books/FilePanels.tsx";
import { HardcoverKeyLink } from "./books/HardcoverKeyLink.tsx";
import type { FeatureSettingsProps } from "./features.tsx";
import { IgdbImport } from "./games/IgdbImport.tsx";
import { EpicPanel, ItchioPanel, SteamPanel } from "./games/StorePanels.tsx";
import { StremioPanel } from "./sources/StremioPanel.tsx";
import { StremioTitleLinks } from "./sources/StremioTitleLinks.tsx";
import { TraktPanel } from "./sources/TraktPanel.tsx";
import { book_catalog_manifests, book_file_manifests, hardcover_manifest, librarything_manifest, storygraph_manifest } from "../shared/books/manifests.ts";
import { epic_manifest, game_catalog_manifests, igdb_manifest, itchio_manifest, steam_manifest } from "../shared/games/manifests.ts";
import { title_catalog_manifests } from "../shared/library/manifests.ts";
import type { MediaType } from "../shared/library/model.ts";
import { app_info, plugin_kinds, plugins_setting } from "../shared/plugins/app.ts";
import { stremio_manifest, trakt_manifest } from "../shared/sources/manifests.ts";

// ── Api ──────────────────────────────────────────────────────────────────────

export interface PagePluginApi {
  slots: {
    // What the plugin's dialog in Settings shows below its settings, such as signing in and importing.
    panel: ComponentType<FeatureSettingsProps>;
    // Buttons beside a title's name; imdb_id is "" when neither the title nor TMDB has one.
    title_actions: ComponentType<{ media_type: MediaType; imdb_id: string }>;
  };
}

const trakt_page = define_plugin<PagePluginApi>({ ...trakt_manifest, start: (context) => context.fill_slot("panel", TraktPanel) });

const stremio_page = define_plugin<PagePluginApi>({
  ...stremio_manifest,
  start: (context) => {
    context.fill_slot("panel", StremioPanel);
    // The Web button follows the address in the plugin's settings, read again on each draw.
    context.fill_slot("title_actions", (props) => <StremioTitleLinks {...props} web_address={String(context.settings().web_address ?? "")} />);
  },
});

// What a dialog shows below the plugin's settings, by plugin id, such as IGDB's data export or Epic's sign-in.
const panels: Record<string, ComponentType<FeatureSettingsProps>> = {
  [igdb_manifest.id]: IgdbImport,
  [hardcover_manifest.id]: HardcoverKeyLink,
  [steam_manifest.id]: SteamPanel,
  [itchio_manifest.id]: ItchioPanel,
  [epic_manifest.id]: EpicPanel,
  [storygraph_manifest.id]: StoryGraphPanel,
  [librarything_manifest.id]: LibraryThingPanel,
};

// A catalogue's or store's page side has only its settings and, for some, a panel.
const catalog_pages = [...title_catalog_manifests, ...book_catalog_manifests, ...book_file_manifests, ...game_catalog_manifests, epic_manifest].map((manifest) =>
  define_plugin<PagePluginApi>({
    ...manifest,
    start: (context) => {
      const panel = panels[manifest.id];
      if (panel) context.fill_slot("panel", panel);
    },
  }),
);

const bundled_pages = [trakt_page, stremio_page, ...catalog_pages];

// ── Host ─────────────────────────────────────────────────────────────────────

let current: { host: PluginHost<PagePluginApi>; added: Promise<void> } | null = null;

// The page's host with the bundled plugins added; X-App adds the plugins folder's and starts it before the pages draw.
function page_plugins(): { host: PluginHost<PagePluginApi>; added: Promise<void> } {
  if (current) return current;
  const host = create_plugin_host<PagePluginApi>({
    app: app_info,
    kinds: [...plugin_kinds],
    storage: {
      read: async () => (await calls().get_settings())[plugins_setting] as PluginRecords | undefined,
      write: (records) => calls().set_setting(plugins_setting, records),
    },
    on_error: (plugin_id, error) => console.warn(`plugin ${plugin_id}:`, error),
  });
  const added = (async () => {
    for (const plugin of bundled_pages) await host.add(plugin);
  })();
  current = { host, added };
  return current;
}

// The host the Plugins page shows, its plugins' controls drawn from their panel slot.
export function page_plugin_host(): PluginHost<PagePluginApi> {
  return page_plugins().host;
}

// The host once its bundled plugins are in and it has started, which render_app does first in the app itself.
export async function start_page_plugins(): Promise<PluginHost<PagePluginApi>> {
  const { host, added } = page_plugins();
  await added;
  await host.start();
  return host;
}

// The started host, or null while it starts.
export function use_page_plugins(): PluginHost<PagePluginApi> | null {
  const [host, set_host] = useState<PluginHost<PagePluginApi> | null>(null);
  useEffect(() => void start_page_plugins().then(set_host), []);
  return host;
}

// For tests, which each start from nothing.
export function forget_page_plugins(): void {
  current = null;
}

// One of a plugin's settings as the page's settings hold it, or its manifest's default.
export function plugin_value(settings: Record<string, unknown>, manifest: PluginManifest, key: string): unknown {
  const stored = (settings[plugins_setting] as PluginRecords | undefined)?.[manifest.id]?.settings?.[key];
  return stored ?? manifest.settings?.find((field) => field.key === key)?.default ?? "";
}
