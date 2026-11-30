// What each part of X-Media-Tracker, such as the library or its history, brings to the one database every device keeps,
// and the helpers every feature shares.

// ── Imports ──────────────────────────────────────────────────────────────────

import { open_drizzle, type Drizzle } from "@x-tech-laboratories/x-app/drizzle";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

// ── Features ─────────────────────────────────────────────────────────────────

// Each feature brings its tables, calls and settings to the base app's one database; a call that leaves work running
// answers with a Background, whose writes the history and the other pages hear of once the work has finished.
export { Background, define_feature, type Feature, type StoreMethod } from "@x-tech-laboratories/x-app/app/define";

// A new id that every device can make on its own without clashing.
export function new_id(): string {
  return crypto.randomUUID();
}

const drizzles = new WeakMap<SqlDatabase, Drizzle>();

// Typed queries on the connection given, made once per connection.
export function drizzle_of(database: SqlDatabase): Drizzle {
  let drizzle = drizzles.get(database);
  if (!drizzle) drizzles.set(database, (drizzle = open_drizzle(database)));
  return drizzle;
}
