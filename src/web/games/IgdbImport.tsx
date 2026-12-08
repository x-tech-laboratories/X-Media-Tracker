// IGDB's data export taken in from its plugin's dialog in Settings: its lists as statuses and collections, with ratings and reviews.

// ── Imports ──────────────────────────────────────────────────────────────────

import { FileButton } from "@x-tech-laboratories/x-app/web/react/controls";
import { SettingRow } from "@x-tech-laboratories/x-app/web/react/layout";
import { toast } from "@x-tech-laboratories/x-app/web/react/toasts";

import { calls } from "../api.ts";

// ── Import ───────────────────────────────────────────────────────────────────

export function IgdbImport() {
  async function import_export(text: string): Promise<void> {
    try {
      const report = await calls().import_igdb_export(text);
      toast(`Imported ${report.added} new game(s) and merged ${report.updated} already here. Refresh in Games finds the new ones' details.`, { tone: "good" });
    } catch (error) {
      toast(`Could not import: ${(error as Error).message}`, { tone: "bad" });
    }
  }

  return (
    <SettingRow
      label="Import from IGDB"
      hint="The index.html from IGDB's data export (Settings → Privacy, unzipped): Want to Play, Playing and Played become statuses, your own lists collections, with ratings and reviews. Games are matched by title."
    >
      <FileButton label="Import IGDB…" picker_label="IGDB export file" accept="text/html,.html" on_text={(text) => void import_export(text)} />
    </SettingRow>
  );
}
