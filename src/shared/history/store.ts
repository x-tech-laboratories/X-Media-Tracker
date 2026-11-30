// Every change to the things a person keeps, such as a title with its watched episodes, a book with its reads or a collection, kept as
// versions through X-App's item history: any version can be restored, and a deleted item brought back. The versions sync.

// ── Imports ──────────────────────────────────────────────────────────────────

import { item_history_feature, type ItemKind, type Snapshot } from "@x-tech-laboratories/x-app/app/item_history";
import { read_setting, write_setting } from "@x-tech-laboratories/x-app/settings";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

export type { ItemChange, Snapshot } from "@x-tech-laboratories/x-app/app/item_history";

// ── Items ────────────────────────────────────────────────────────────────────

const first = (snapshot: Snapshot, table: string) => snapshot[table]?.[0];
const count = (snapshot: Snapshot, table: string, word: string) => {
  const total = snapshot[table]?.length ?? 0;
  return `${total} ${word}${total === 1 ? "" : "s"}`;
};

export const item_kinds: ItemKind[] = [
  {
    kind: "title",
    label: "Title",
    item_table: "library_titles",
    levels: [
      { table: "library_titles", column: "id" },
      { table: "library_episodes", column: "title_id" },
      { table: "library_title_collections", column: "title_id" },
    ],
    watches: [
      { table: "library_titles", item_columns: ["id"] },
      { table: "library_episodes", item_columns: ["title_id"] },
      { table: "library_title_collections", item_columns: ["title_id"] },
    ],
    name_of: (snapshot) => String(first(snapshot, "library_titles")?.name ?? "Title"),
    summary: (snapshot) => {
      const title = first(snapshot, "library_titles");
      if (!title) return "";
      return title.media_type === "show" ? `${String(title.status)}, ${count(snapshot, "library_episodes", "episode")} watched` : String(title.status);
    },
  },
  {
    kind: "collection",
    label: "Collection",
    item_table: "library_collections",
    levels: [{ table: "library_collections", column: "id" }],
    watches: [{ table: "library_collections", item_columns: ["id"] }],
    name_of: (snapshot) => String(first(snapshot, "library_collections")?.name ?? "Collection"),
    summary: () => "",
  },
  {
    kind: "book",
    label: "Book",
    item_table: "books_books",
    levels: [
      { table: "books_books", column: "id" },
      { table: "books_reads", column: "book_id" },
      { table: "books_journal", column: "book_id" },
      { table: "books_book_collections", column: "book_id" },
    ],
    watches: [
      { table: "books_books", item_columns: ["id"] },
      { table: "books_reads", item_columns: ["book_id"] },
      { table: "books_journal", item_columns: ["book_id"] },
      { table: "books_book_collections", item_columns: ["book_id"] },
    ],
    name_of: (snapshot) => String(first(snapshot, "books_books")?.title ?? "Book"),
    summary: (snapshot) => {
      const book = first(snapshot, "books_books");
      return book ? `${String(book.status).replace(/_/g, " ")}, ${count(snapshot, "books_reads", "read")}` : "";
    },
  },
  {
    kind: "book_collection",
    label: "Book collection",
    item_table: "books_collections",
    levels: [{ table: "books_collections", column: "id" }],
    watches: [{ table: "books_collections", item_columns: ["id"] }],
    name_of: (snapshot) => String(first(snapshot, "books_collections")?.name ?? "Book collection"),
    summary: () => "",
  },
  {
    kind: "game",
    label: "Game",
    item_table: "games_games",
    levels: [
      { table: "games_games", column: "id" },
      { table: "games_game_collections", column: "game_id" },
    ],
    watches: [
      { table: "games_games", item_columns: ["id"] },
      { table: "games_game_collections", item_columns: ["game_id"] },
    ],
    name_of: (snapshot) => String(first(snapshot, "games_games")?.title ?? "Game"),
    summary: (snapshot) => String(first(snapshot, "games_games")?.status ?? "").replace(/_/g, " "),
  },
  {
    kind: "game_collection",
    label: "Game collection",
    item_table: "games_collections",
    levels: [{ table: "games_collections", column: "id" }],
    watches: [{ table: "games_collections", item_columns: ["id"] }],
    name_of: (snapshot) => String(first(snapshot, "games_collections")?.name ?? "Game collection"),
    summary: () => "",
  },
  {
    kind: "follow",
    label: "Follow",
    item_table: "books_follows",
    levels: [{ table: "books_follows", column: "id" }],
    watches: [{ table: "books_follows", item_columns: ["id"] }],
    name_of: (snapshot) => String(first(snapshot, "books_follows")?.name ?? "Follow"),
    summary: (snapshot) => String(first(snapshot, "books_follows")?.kind ?? ""),
  },
];

// ── Keeping ──────────────────────────────────────────────────────────────

// How many days of changes History keeps until the user chooses.
export const default_history_days = 180;

// The days an older version kept under history.keep_days move to the base's history_days once.
export function move_keep_days(database: SqlDatabase): void {
  const old = read_setting(database, "history.keep_days");
  if (old === undefined) return;
  if (read_setting(database, "history_days") === undefined) write_setting(database, "history_days", old);
  database.prepare("DELETE FROM settings WHERE key = 'history.keep_days'").run();
}

export const history_feature = {
  ...item_history_feature(item_kinds),
  on_open: move_keep_days,
};

// Saves a version of every item the writes so far touched, as the base does after each call.
export function record_history(database: SqlDatabase): void {
  for (const history of history_feature.histories) history.record(database);
}

// Leaves the writes since out of the history, such as a cover download, which follows an address the user already saw change.
export function forget_synced_changes(database: SqlDatabase): void {
  for (const history of history_feature.histories) history.forget_touched(database);
}
