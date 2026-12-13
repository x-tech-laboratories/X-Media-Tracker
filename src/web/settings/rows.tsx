// Helpers that more than one feature's settings use: whether a source's key is set, and a library's stored grid size.

// ── Imports ──────────────────────────────────────────────────────────────────

import { media_grid_sizes, type MediaGridSize } from "@x-tech-laboratories/x-app/web/react/media";

// ── Sources ──────────────────────────────────────────────────────────────────

// Whether a key is set, for a source's row.
export function key_status(settings: Record<string, unknown>, ...keys: string[]): string {
  return keys.every((key) => String(settings[key] ?? "") !== "") ? "Key set" : "No key";
}

// ── Grid size ────────────────────────────────────────────────────────────────

// A stored grid size, or medium when it is none.
export function grid_size_of(value: unknown): MediaGridSize {
  return media_grid_sizes.find((size) => size === value) ?? "medium";
}
