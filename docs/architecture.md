# How X-Movies is put together

## One app, every host

X-Movies runs on X-App's base app. `src/shared/store.ts` is its `define_app`: its name, ports (7750 for the
server, 27751 for sync between devices), files (`movies.db`, backups named `movies-<time>.db`), the `xv` token prefix, the
posters it keeps as synced files, its one host table and its features; Books and Games moved out into X-Books and
X-Games ([decisions.md](decisions.md)). Each entry point is one call into X-App:
`run_server` in `src/server/main.ts`, `run_daemon` in `src/daemon/main.ts`, `run_desktop` in `src/main/index.ts`,
`run_preload` in `src/preload/index.ts` and `render_app` in `src/web/main.tsx`, which picks the host the page runs on:

| Host    | Where the data is                                   | How a call travels                                              | Sync                              |
| ------- | --------------------------------------------------- | --------------------------------------------------------------- | --------------------------------- |
| web     | the server's SQLite file                            | `POST api/call/<method>` with the arguments as JSON             | the server's own `sync_peer`      |
| desktop | the chosen daemon's: this computer's or a server's  | IPC through the preload to the main process, then to the daemon | the local daemon's `sync_peer`    |
| android | SQLite in WebAssembly, saved to IndexedDB           | straight to the store in the same page                          | X-App `sync_peer` in the page     |

The work beside the calls is X-Movies's services, the same on the server and the daemon
(`src/server/services.ts`): the plugins folder's store sides, poster downloads and scheduled imports. The daemon's
services (`src/daemon/services.ts`) are the server's. The phone downloads posters itself (`src/web/hosts/phone_covers.ts`). The server and the daemon both answer `cover_files`
(`src/shared/cover_files.ts`), which reads the kept cover images by name and keeps the ones an imported file brings: a
section's export carries each kept cover's image in its `covers` table, and an import keeps an item's cover only when
the file brought its image, so a library moved by export and import keeps its covers. A phone has no such host, so its
exports carry no images and covers imported there are downloaded again.

## The desktop app

The desktop app is two programs, as X-App runs every desktop app: a daemon that holds `movies.db` in the profile with
its backups, covers and plugins, runs sync and the services, and answers on a Unix socket with the window closed; and
the window, which starts it and passes every call of the page to the daemon chosen under Settings → Connections (This
computer, or an X-Movies server signed in to as this device). This computer's sync, peer listening,
certificates and own settings always go to its own daemon. Covers show from
`x-movies-file://<name>` and the plugins' web files through `read_plugin_file`, each from this computer's
folders or by GET from the server in use. The window opens Stremio's links in its own app.

Views never ask which host they are on. They call `calls().<method>(...)` from `src/web/api.ts` and load with
`use_data`, which reloads quietly whenever `data_watch` is bumped: after this page writes, and when another page or
device changed something.

TMDB is asked from wherever the store runs: the server, the desktop app's daemon, or the phone's page through
Capacitor's native HTTP, so no browser cross-origin rule applies.

## Features

A feature is two folders:

- `src/shared/<feature>/store.ts` exports a `define_feature({ id, migrations, tables, methods, api, setting_defaults })`.
  - Tables are written once in `schema.ts`; `npm run db:generate` writes each change as a migration under `migrations/`
    and bundles them into `migrations/index.ts`. A released migration is never edited.
  - `tables` lists the tables that sync, parents first, read by `synced_tables(...)` from the schema's primary keys.
  - `methods` take the database first, then the page's arguments, and run synchronously or return a promise. A method
    that only reads is named `list_`, `get_`, `search_`, `lookup_` or `export_`.
  - `api` describes every method for other programs in `src/shared/<feature>/api.ts`; the server serves them as MCP
    tools at `/api/mcp`, as `/api/openapi.json`, and lets `/api/call/<method>` take the arguments by name.
  - Settings keys are namespaced, such as `library.poster_size`, with their defaults in the feature's `settings.ts`.
- `src/web/<feature>/index.tsx` exports its view, its pages for the sidebar, its sections for the Settings page and
  anything it puts in the top bar, such as the library's search.

`src/shared/store.ts` and `src/web/pages.tsx` list the features; nothing else knows them. Each page in
`src/web/pages.tsx` is a section of the sidebar: Movies & Series (`#/movies`, which `#/library` still opens), with its search in the top
bar (`use_chrome`) and its own category on the Settings page, beside the base's sections, then History and the app's
Plugins.

## The library

`src/shared/library/`:

- `model.ts` holds the rules that need no database, and is the one library file the page imports for more than types:
  episode runs (`s01e01-e10,s02e01`), status from progress, title keys, pasted links, sorting, and the Library's
  filters with each choice's count narrowed by every other filter but its own.
- `schema.ts`: `library_titles`, keyed by the strongest id (`tmdb:movie:…` or `tmdb:show:…`, else `imdb:…`, else `trakt:movie:…` or
  `trakt:show:…`, else a catalogue from the plugins folder's, such as `shelfdb:8`; titles added before 2026-12-18 keep
  `tmdb:…` and `trakt:…` without the type) so two devices adding the same title make one row, with `other_ids`
  for catalogues with no column of their own, a sync map column so each catalogue's id syncs on its own; `library_episodes`, one row per watched episode, so two devices ticking
  different episodes both keep theirs; `library_collections` with an optional `library_collection_groups` row, and
  `library_title_collections` between titles and collections.
- `tmdb.ts` is the TMDB client.
- A title is found by any shared id, so a title first known only by its IMDb id is matched once TMDB names it.

## Plugins

Every source and catalogue is a bundled X-App plugin, one per service, each named once by a manifest: the sources' in
`src/shared/sources/manifests.ts`, the catalogue's in `src/shared/library/manifests.ts` (TMDB). A manifest lists the service's own settings, its keys
marked `secret`, and its kind (`title_source`), by which X-App's Plugins page groups them.

- The store's side (`src/shared/plugins/host.ts`) is a plugin host that `open_plugin_host` makes afresh for each use, so
  a plugin switched on, or given a key, on any device holds at once. Plugins provide an `importer` or a `title_catalog`.
- Both hosts keep on or off and each plugin's settings in the synced `plugins` setting. `without_secret_settings`
  (`src/shared/settings.ts`) replaces each secret that is set with X-App' `hidden_secret` in what the server, the API
  and MCP give, and writing `plugins` back, or importing a settings file, gives a still hidden secret its stored value.
- A feature's `on_open` runs each time the database opens; the library's moves the TMDB key once kept as a setting
  into its plugin (`move_settings_into_plugins`).
- Plugins from a folder (`docs/plugins.md`) are loaded by the server from the config's `plugins_folder` (`plugins/`
  beside its database under the NixOS module) and by the desktop from its profile, with X-App' `load_plugin_folder` and their `store` side; `use_folder_plugins` adds them to
  every host after the bundled ones, and the host hands every plugin the `services` the store gives
  (`know_plugin_services` in `src/shared/store.ts`). The page imports their `web` side with `load_plugin_modules`: from
  the server's `/api/plugins/` behind sign-in, or on the desktop through `page().read_plugin_file` and `bridge_fetch_text`
  from the daemon the window works on. A phone loads none.
- The page's side (`src/web/plugins.tsx`) gives each plugin a row on X-App's Plugins page, whose dialog shows its on or
  off, its settings and what it puts in the `panel` slot, such as Trakt's or Stremio's sign-in; Stremio also fills
  `title_actions` on each title's page.

Sources:

- `list_sources`, `run_source_import` and `run_due_imports` (`src/shared/sources/store.ts`) go through the importers of
  Trakt, Stremio and any from the plugins folder; each importer gives the counts added and updated.
- Each source is also a feature, `src/shared/sources/<source>/`, with its calls and their specs, its settings (its keys
  and tokens listed as secret settings) and, for Trakt, its archive table. Its calls refuse while its plugin is off.
- Trakt and Stremio import through `apply_import` (`src/shared/library/importing.ts`): TMDB is asked first, then one
  transaction writes, matching on any id and merging episodes.
- `keep_importing` (`src/shared/sources/schedule.ts`) checks the automatic imports hourly on the server and the desktop.

TMDB (`src/shared/library/plugins.ts`) provides the `title_catalog`: its client with the key from its settings, or
why it cannot be asked, and a search and a lookup in the `TitleCatalog` shape every movies and shows catalogue shares.
`tmdb_of` refuses with that reason, or because the plugin is off, and `tmdb_if_ready` gives null instead, for a refresh
or an import that goes on without TMDB. Cast, seasons, IMDb lookups and links stay TMDB's own. `search_titles` joins every
catalogue's search; adding by `add_title_by_ids`, a refresh and `lookup_title_sources` ask each other catalogue by its own
id first, for a TMDB or IMDb id it may know, then TMDB, whose answer wins.

## Merging

`src/shared/merging.ts` holds what merging shares: a catalogue's answer in a tracked row's own shape, and the checks
before a merge writes. Each feature's store has `lookup_<kind>_sources`, each catalogue's own answer from the same
lookups as adding, and `merge_<kind>s`, which writes the values picked onto the copy kept, moves the others' episodes
and collections to it and removes them, in one transaction. The page's window is `src/web/merging.tsx` on X-App'
`MergeGrid`, with the library's fields in `src/web/library/merge.tsx`.

## Import and export

`src/shared/transfer.ts` moves a section in and out as tables: `transfer_file` writes them as one JSON export,
`transfer_csv` as one CSV file per table through X-App' `csv`, and `read_transfer` reads either back into rows typed by
each column, refusing another kind's export, such as an earlier version's Books or Games export. `meet_row` fills what a
tracked item lacks and calls a different value of a column the user keeps a conflict. Each feature's `transfer.ts` names
its tables and the columns the user keeps, and its `import_<kind>_file` matches items by any id, maps collections by
name, adds episodes without repeats, and answers the conflicts with the file's values. The page (`src/web/transfer.tsx`)
zips and unzips the CSV files through X-App' `zip`, and `settle_imported` opens the merge window for each conflict with
the file as a column. Settings travel on their own as `export_settings` and `import_settings`, which leave out the
secret settings each feature names unless asked.

## History

`src/shared/history/store.ts` keeps a version of every title (with its episodes and collections) and every collection
a write touches through X-App's `item_history_feature`. The base records after every write, so the page, the API and MCP
are all covered; writes that arrive by sync are left to the device that made them. Versions older than `history_days`
(180 unless changed) are pruned, each item keeping its newest.

## Sync

The server and every device run the same store, and each is a peer of the others through X-App `sync_peer`. X-App
`sync_engine` stamps every write to a synced table through triggers, value by value; the newest write of each value
wins. Two copies pair once through a code shown by the one the other can reach, then merge with nothing asked. Each
sends its changes within seconds, takes the other's in the same round trip, and keeps working offline. The server
answers peers at `api/sync/peer` with no sign-in, since every call is sealed between the two devices, and serves its own
pairings under `api/sync/` to admins.

## Covers

`src/shared/covers.ts` keeps every title's poster on every device. `library_titles` has `cover_file`, the name of a
file synced through X-App `sync_files` (the sha256 of its bytes), and `cover_file_from`, the address it was taken from,
or `custom` for one set by hand, which is never replaced. `keep_fetching_covers` runs on the server, the desktop and the
phone. Every minute, and soon after a write, it downloads the image of each title whose address, its poster at
`library.saved_poster_size`, differs from `cover_file_from`. Each sync peer is given `referenced_covers`, so after each
exchange it sends the other device the files it lacks and fetches the ones it lacks itself. The page shows a kept
poster through `use_cover` (`src/web/covers.tsx`), with the base's `page().file_src` naming where each host serves it
from: the server's `api/files/<name>`, the desktop's `x-movies-file://<name>` scheme, or a blob address on the
phone. The posters are the app's `synced_files`, kept in `covers/` beside the database. It falls back to the address
until the file is there.

X-Movies starts its own `movies.db`; a library moves in from X-Media-Tracker through an export and import.
