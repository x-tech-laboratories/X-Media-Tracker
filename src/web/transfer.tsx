// The Import and export rows of each section's settings and of General: a section as JSON or as a zip of CSV files, with
// the kept cover images, read back with each item the file says otherwise of settled in the merge window, and the
// settings as JSON.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useRef, useState, type ChangeEvent } from "react";
import { csv_records, write_csv_records } from "@x-tech-laboratories/x-app/csv";
import { today } from "@x-tech-laboratories/x-app/dates";
import { FileButton, Switch } from "@x-tech-laboratories/x-app/web/react/controls";
import { SettingRow, type SettingsSection } from "@x-tech-laboratories/x-app/web/react/layout";
import { toast } from "@x-tech-laboratories/x-app/web/react/toasts";
import { plural } from "@x-tech-laboratories/x-app/web/format";
import { is_zip, unzip_text_files, zip_text_files } from "@x-tech-laboratories/x-app/zip";

import { calls, cover_files } from "./api.ts";
import { save_file, save_text, take_picked } from "./files.ts";
import { settle_imported, type MergeKind, type Tracked } from "./merging.tsx";
import type { Row, TransferInput, TransferReport } from "../shared/transfer.ts";

// ── Files ────────────────────────────────────────────────────────────────────

// One JSON export, or CSV files picked together or in a zip, by their names.
export async function transfer_input(files: File[]): Promise<TransferInput> {
  if (files.length === 1 && /\.json$/i.test(files[0]!.name)) return { json: await files[0]!.text() };
  const csv: Record<string, string> = {};
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (is_zip(bytes)) Object.assign(csv, Object.fromEntries(Object.entries(unzip_text_files(bytes)).filter(([name]) => /\.csv$/i.test(name))));
    else if (/\.json$/i.test(file.name)) throw new Error("Pick a JSON export on its own.");
    else csv[file.name] = new TextDecoder().decode(bytes);
  }
  return { csv };
}

// ── Covers ───────────────────────────────────────────────────────────────────

// How many cover images go to or from the host in one call.
const covers_at_once = 50;

function in_batches<Item>(items: Item[]): Item[][] {
  return Array.from({ length: Math.ceil(items.length / covers_at_once) }, (_, index) => items.slice(index * covers_at_once, (index + 1) * covers_at_once));
}

// Every kept cover the rows of an export name.
function cover_names(tables: Record<string, Row[]>): string[] {
  return [...new Set(Object.values(tables).flatMap((rows) => rows.map((row) => row.cover_file)))].filter((name): name is string => typeof name === "string" && name !== "");
}

// Each cover's image as base64, read from the host that keeps them, or none where no host does, as on a phone.
async function read_covers(names: string[]): Promise<Row[]> {
  const host = cover_files();
  if (!host) return [];
  const read: Row[] = [];
  for (const batch of in_batches(names)) for (const [name, data] of Object.entries(await host.read_cover_files(batch))) read.push({ name, data });
  return read;
}

// Keeps the images a file carries on the host and gives the names kept, without their data; none where no host keeps them.
async function keep_covers(covers: Row[]): Promise<Row[]> {
  const host = cover_files();
  if (!host) return [];
  const kept: string[] = [];
  const files = covers.filter((cover) => typeof cover.name === "string" && typeof cover.data === "string");
  for (const batch of in_batches(files)) kept.push(...(await host.keep_cover_files(Object.fromEntries(batch.map((cover) => [cover.name as string, cover.data as string])))));
  return kept.map((name) => ({ name }));
}

async function with_covers_json(file: unknown): Promise<unknown> {
  const tables = (file as { tables: Record<string, Row[]> }).tables;
  return { ...(file as object), tables: { ...tables, covers: await read_covers(cover_names(tables)) } };
}

async function with_covers_csv(files: Record<string, string>): Promise<Record<string, string>> {
  const tables = Object.fromEntries(Object.entries(files).map(([name, text]) => [name, csv_records(text) as Row[]]));
  return { ...files, "covers.csv": write_csv_records(["name", "data"], (await read_covers(cover_names(tables))) as Record<string, string>[]) };
}

// The file as the import reads it, its covers' images kept on the host first and left out of what is sent.
async function covers_kept(input: TransferInput): Promise<TransferInput> {
  if ("json" in input) {
    let file = input.json;
    if (typeof file === "string") {
      try {
        file = JSON.parse(file);
      } catch {
        return input;
      }
    }
    const tables = (file as { tables?: Record<string, unknown> } | null)?.tables;
    if (!tables || typeof tables !== "object") return input;
    const covers = Array.isArray(tables.covers) ? (tables.covers as Row[]) : [];
    return { json: { ...(file as object), tables: { ...tables, covers: await keep_covers(covers) } } };
  }
  const key = Object.keys(input.csv).find((name) => name.split("/").at(-1)!.toLowerCase() === "covers.csv");
  if (!key) return input;
  const { [key]: text, ...rest } = input.csv;
  return { csv: { ...rest, "covers.csv": write_csv_records(["name"], (await keep_covers(csv_records(text!) as Row[])) as Record<string, string>[]) } };
}

export function report_text(report: TransferReport, noun: string): string {
  const parts = [`Added ${plural(report.added, noun)}`, `updated ${report.updated}`, `${report.unchanged} unchanged`];
  const settle = report.conflicts.length > 0 ? ` ${plural(report.conflicts.length, noun)} differ from the file; settle each in turn.` : "";
  return `${parts.join(", ")}.${settle}`;
}

// ── Sections ─────────────────────────────────────────────────────────────────

export interface TransferSpec<Item extends Tracked> {
  // Such as "movies", in the files' names.
  name: string;
  // Such as "title", in what the import reports.
  noun: string;
  // What the files hold, for the section's hint.
  holds: string;
  export_json: () => Promise<unknown>;
  export_csv: () => Promise<Record<string, string>>;
  import_file: (input: TransferInput) => Promise<TransferReport>;
  // The merge window's kind and the tracked items, read after the import.
  merging: () => Promise<{ kind: MergeKind<Item>; items: Item[] }>;
}

function TransferRows<Item extends Tracked>({ spec }: { spec: TransferSpec<Item> }) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, set_busy] = useState(false);
  const file_name = (extension: string) => `x-media-tracker-${spec.name}-${today()}.${extension}`;

  async function run(work: () => Promise<void>): Promise<void> {
    set_busy(true);
    try {
      await work();
    } catch (error) {
      toast((error as Error).message, { tone: "bad" });
    } finally {
      set_busy(false);
    }
  }

  const export_json = () => run(async () => save_text(file_name("json"), JSON.stringify(await with_covers_json(await spec.export_json()), null, 2)));
  const export_csv = () => run(async () => save_file(file_name("zip"), new Blob([zip_text_files(await with_covers_csv(await spec.export_csv())) as Uint8Array<ArrayBuffer>], { type: "application/zip" })));

  async function import_files(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const files = take_picked(event);
    if (files.length === 0) return;
    await run(async () => {
      const report = await spec.import_file(await covers_kept(await transfer_input(files)));
      toast(report_text(report, spec.noun), { tone: "good" });
      if (report.conflicts.length === 0) return;
      const { kind, items } = await spec.merging();
      settle_imported(kind, report.conflicts, items);
    });
  }

  return (
    <>
      <SettingRow label="Export" hint="JSON keeps everything in one file; CSV gives a zip with one spreadsheet per table. Both carry the cover images, except on a phone.">
        <button type="button" disabled={busy} onClick={() => void export_json()}>
          Export JSON
        </button>
        <button type="button" disabled={busy} onClick={() => void export_csv()}>
          Export CSV
        </button>
      </SettingRow>
      <SettingRow label="Import" hint={`A JSON export, a CSV zip, or its CSV files picked together. Nothing is removed: new ${spec.noun}s are added, and where the file says otherwise of one already here you pick what it keeps.`}>
        <input ref={picker} type="file" multiple accept=".json,.zip,.csv,application/json,application/zip,text/csv" hidden aria-label={`${spec.name} export file`} onChange={(event) => void import_files(event)} />
        <button type="button" disabled={busy} onClick={() => picker.current?.click()}>
          Import…
        </button>
      </SettingRow>
    </>
  );
}

export function transfer_section<Item extends Tracked>(spec: TransferSpec<Item>): SettingsSection {
  return { id: `${spec.name}-files`, heading: "Import and export", hint: spec.holds, content: <TransferRows spec={spec} /> };
}

// ── Settings ─────────────────────────────────────────────────────────────────

function SettingsTransfer() {
  const [with_secrets, set_with_secrets] = useState(false);

  async function export_settings(): Promise<void> {
    try {
      save_text(`x-media-tracker-settings-${today()}.json`, JSON.stringify(await calls().export_settings(with_secrets), null, 2));
    } catch (error) {
      toast((error as Error).message, { tone: "bad" });
    }
  }

  async function import_settings(text: string): Promise<void> {
    try {
      const report = await calls().import_settings(text);
      toast(`Changed ${plural(report.changed, "setting")}; ${report.unchanged} already matched.`, { tone: "good" });
    } catch (error) {
      toast((error as Error).message, { tone: "bad" });
    }
  }

  return (
    <>
      <SettingRow label="Export settings" hint={with_secrets ? "The file holds your keys and tokens for other services; keep it private." : "Keys and tokens for other services, such as TMDB's, are left out."}>
        <Switch label="Include keys and tokens" show_label checked={with_secrets} on_change={set_with_secrets} />
        <button type="button" onClick={() => void export_settings()}>
          Export JSON
        </button>
      </SettingRow>
      <SettingRow label="Import settings" hint="A settings export; every setting it holds is set, and any it leaves out, such as keys and tokens, keeps its value.">
        <FileButton label="Import…" picker_label="Settings export file" accept=".json,application/json" on_text={(text) => void import_settings(text)} />
      </SettingRow>
    </>
  );
}

export function settings_transfer_section(): SettingsSection {
  return { id: "settings-files", heading: "Import and export", hint: "Every setting, by its key, as one JSON file to keep or to carry to another server or device.", content: <SettingsTransfer /> };
}
