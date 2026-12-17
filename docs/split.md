# Splitting into X-Movies, X-Books and X-Games

X-Media-Tracker becomes three apps on X-App, as [decisions.md](decisions.md) records. The three features share no
code, so the split comes first and each app keeps its own copy of the tracked-item layer. That layer then moves into
X-App through its [low-code inventory](https://github.com/x-tech-laboratories/X-App/blob/main/docs/low-code-inventory.md),
part by part, each pull request moving all three apps.

## What moves into X-App later

Each part enters X-App as a field type, view or action of its low-code plan, merged with the other apps' variants of
the same capability. In the three apps it replaces:

| Shared part | Replaces in each app |
| --- | --- |
| Tracked items: collections with groups, statuses in groups, `other_ids`, the strongest id as the key, merging | `*_collections` and `*_collection_groups` tables, `collection_named`, `set_*_collections`, the merge calls in each `store.ts`; `src/shared/other_ids.ts`; Games' status groups in `games/model.ts` |
| Filters with counts, sorting and grouping for a library | `facet_counts`, `filter_*`, `sort_keys`, `sort_labels` in each `model.ts`; `src/web/grouping.tsx` |
| Catalogue machinery: the contract a plugin provides, search-all with joining, filling, paced requests, pasted links | the joining in `books/catalog.ts` and `games/catalog.ts`, the pacing in the Wikidata and MobyGames clients, `refresh_library`'s few-at-a-time loop |
| Importers and their schedule | `src/shared/sources/` |
| JSON and CSV export and import of a kind's rows | `src/shared/transfer.ts`, each feature's `transfer.ts` (keeping each app's own file formats, such as StoryGraph's) |
| Covers: downloading, keeping the first that serves, set by hand | `src/shared/covers.ts`, `src/web/covers.tsx`, `src/web/hosts/phone_covers.ts` |
| The plugin host's catalogue and importer kinds | most of `src/shared/plugins/host.ts` and `app.ts`; each app keeps only its own services |
| `LibraryView`: covers or a table, cover sizes, filters with counts, sort, group headings | `LibraryTab.tsx`, `BooksLibrary.tsx`, `GamesLibrary.tsx` |
| Item page parts: status picker, rating, collections, notes, what the catalogues say | the shared halves of `TitleView.tsx`, `BookView.tsx`, `GameView.tsx`, `StatusPicker.tsx` |
| `CatalogSearch` in the top bar: the library and every catalogue at once, add, pasted links | `SearchView.tsx`, `BookSearch.tsx`, `GameSearch.tsx` |
| `MergeWindow`, collections settings, `SecretRow`, `use_refresh` | `src/web/merging.tsx`, each `merge.tsx`, `src/web/settings/rows.tsx`, `src/web/refresh.ts` |

## What each app keeps

- **X-Movies:** titles and episodes, a show's status from its episodes, the TMDB plugin, the Trakt and Stremio
  importers.
- **X-Books:** books, reads, the journal, series order, follows and releases with their alerts, goals and the Goals &
  stats dashboards; the BookBrainz, Open Library, Hardcover and Wattpad plugins; StoryGraph and LibraryThing files.
- **X-Games:** games, DLC, platforms and stores, playtime, editions; the game catalogue plugins; Steam, itch.io and Epic
  imports, Steam categories, launchers and Lutris; the IGDB export.

## Steps

1. **Docs.** This plan and the decisions.
2. **Exports carry everything.** Each feature's export round-trips through an import into an empty database with
   nothing lost, as the data decision needs.
3. **The split.** Done: [X-Books](https://github.com/x-tech-laboratories/X-Books) and
   [X-Games](https://github.com/x-tech-laboratories/X-Games), each filled from this repo's history by `git filter-repo`
   and cut down to its own feature, with its own ports, token prefix, database file, Android app id, Nix package and
   NixOS module: X-Books on 7810 (sync 27811) with tokens `xk_`, X-Games on 7820 (sync 27821) with `xg_`. X-Movies
   keeps 7750 and 27751.
4. **X-Movies.** The cut-down is done (2026-12-17): the books and games features and their plugins are removed, and the
   README points at the other two. X-Movies has its own identity (`movies.db`, `X_MOVIES`, `xv_`,
   `com.xtechlaboratories.xmovies`), so Movies & Series moves by export and import as well. Still to come: the repo's
   rename to X-Movies.
5. **Deployment.** The server's NixOS configuration runs the three services; each device's data moved by export and
   import.
6. **Into X-App, one part at a time.** On X-App's low-code path: parts without stored data first, then the rest as the
   entity layer reaches them. Each is an X-App pull request and release, then a pull request in each of the three apps
   that moves it onto the shared part and deletes its copy, with the tests unchanged in what they check.

## Open questions

- Whether a plugin from the plugins folder written for X-Media-Tracker keeps loading in X-Movies, X-Books or X-Games
  (each checks the plugin's `app`).
