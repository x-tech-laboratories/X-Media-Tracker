// Cover images carried in an export: the server and the desktop daemon read the kept files by name and keep the files a
// file brings, so a library moved by export and import keeps every cover without downloading it again.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { ApiSpec } from "@x-tech-laboratories/x-app/api_spec";
import { hash_bytes, is_file_name, type SyncFileStore } from "@x-tech-laboratories/x-app/sync_files";

import type { Row, TransferTable } from "./transfer.ts";

// ── Calls ────────────────────────────────────────────────────────────────────

export interface CoverFileMethods {
  // Each kept file among the names, as base64 by its name; a name not kept here is left out.
  read_cover_files: (names: string[]) => Promise<Record<string, string>>;
  // Keeps each file whose bytes match its name and gives the names kept.
  keep_cover_files: (files: Record<string, string>) => Promise<string[]>;
}

export const cover_files_api: ApiSpec<CoverFileMethods> = {
  read_cover_files: {
    description: "Reads kept cover images by their file names (the cover_file of a title, book or game), each as base64 by its name, for an export to carry. A name not kept here is left out.",
    params: [{ name: "names", schema: { type: "array", items: { type: "string" }, description: "Cover file names, each the sha256 of its bytes in lowercase hex." } }],
  },
  keep_cover_files: {
    description: "Keeps cover images an export carried, given as base64 by file name, and gives the names kept. A file whose bytes do not match its name is left out.",
    params: [{ name: "files", schema: { type: "object", additionalProperties: { type: "string" }, description: "Each image as base64, by its file name." } }],
  },
};

// ── Base64 ───────────────────────────────────────────────────────────────────

export function to_base64(bytes: Uint8Array): string {
  let text = "";
  for (let start = 0; start < bytes.length; start += 0x8000) text += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(text);
}

export function from_base64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
}

// ── Host ─────────────────────────────────────────────────────────────────────

export function cover_file_methods(store: SyncFileStore): CoverFileMethods {
  return {
    read_cover_files: async (names) => {
      const read: Record<string, string> = {};
      for (const name of new Set(names)) {
        const bytes = is_file_name(name) ? await store.read(name) : undefined;
        if (bytes) read[name] = to_base64(bytes);
      }
      return read;
    },
    keep_cover_files: async (files) => {
      const kept: string[] = [];
      for (const [name, data] of Object.entries(files)) {
        if (!is_file_name(name) || typeof data !== "string") continue;
        let bytes: Uint8Array;
        try {
          bytes = from_base64(data);
        } catch {
          continue;
        }
        if ((await hash_bytes(bytes)) !== name) continue;
        if (!(await store.has(name))) await store.write(name, bytes);
        kept.push(name);
      }
      return kept;
    },
  };
}

// ── Transfer ─────────────────────────────────────────────────────────────────

// The covers an export carries, by name; the page fills in each image's data, and an import reads only the names.
export const covers_table: TransferTable = { name: "covers", columns: { name: "text" } };

// The columns that name a row's kept cover.
export const cover_columns = { cover_file: "text", cover_file_from: "text" } as const;

// A row's kept cover stays only when the file came with it; otherwise the cover is downloaded again from its address.
export function keep_carried_covers(rows: Row[], covers: Row[]): Row[] {
  const carried = new Set(covers.map((cover) => String(cover.name ?? "")));
  return rows.map((row) => {
    if (typeof row.cover_file === "string" && row.cover_file && carried.has(row.cover_file)) return row;
    const { cover_file: _file, cover_file_from: _from, ...rest } = row;
    return rest;
  });
}
