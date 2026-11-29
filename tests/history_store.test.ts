import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { bind_methods, open_store, sync_engine } from "../src/shared/store.ts";
import { seed_library } from "./library_sample.ts";

function open_methods() {
  const database = new DatabaseSync(":memory:");
  open_store(database);
  return { database, store: bind_methods(() => database, () => undefined) };
}

describe("history", () => {
  it("keeps a version of a title for every change, its episodes included, and brings a removed one back whole", () => {
    const { database, store } = open_methods();
    seed_library(database);
    store.set_episodes_watched("tmdb:95396", [{ season: 2, from: 2, to: 9 }], true, 19);

    const versions = store.list_item_history("title", "tmdb:95396");
    expect(versions.map((version) => version.change)).toEqual(["edited", "created"]);
    expect(versions[0]).toMatchObject({ kind: "title", kind_label: "Title", item_name: "Severance", summary: "watching, 18 episodes watched", origin: "here" });

    store.remove_title("tmdb:95396");
    expect(store.get_title("tmdb:95396")).toBeNull();
    const removed = store.list_recent_changes(10).find((change) => change.item_id === "tmdb:95396")!;
    expect(removed.change).toBe("deleted");

    store.restore_item_version("title", removed.id);
    const back = store.get_title("tmdb:95396")!;
    expect(back.watched_episodes).toBe("s01e01-e09,s02e01-e09");
    expect(back.collection_ids).toHaveLength(2);
    expect(store.list_item_history("title", "tmdb:95396")[0]!.change).toBe("restored");
  });

  it("syncs the versions, and records a change only on the device that made it", () => {
    const phone = open_methods();
    const desktop = open_methods();
    const mood = phone.store.save_collection({ name: "Comfort", group_id: null });

    sync_engine.apply_changes(desktop.database, sync_engine.collect_changes_since(phone.database, 0, "").changes);
    expect(desktop.store.list_item_history("collection", mood).map((version) => [version.change, version.origin])).toEqual([["created", "elsewhere"]]);

    desktop.store.save_collection({ name: "Crime", group_id: null });
    expect(desktop.store.list_item_history("collection", mood)).toHaveLength(1);
  });

  it("moves the days an older version kept under history.keep_days to the base's history_days, once", () => {
    const { database } = open_methods();
    database.prepare("INSERT INTO settings (key, value) VALUES ('history.keep_days', '30')").run();

    open_store(database);
    const store = bind_methods(() => database, () => undefined);

    expect(store.get_settings()).toMatchObject({ history_days: 30 });
    expect(database.prepare("SELECT 1 FROM settings WHERE key = 'history.keep_days'").get()).toBeUndefined();
  });
});
