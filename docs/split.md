# Splitting into X-Movies, X-Books and X-Games

X-Media-Tracker becomes three apps on X-App, as [decisions.md](decisions.md) records. The shared layer moves into X-App
first, while the three features still sit in one repo and one test suite, so each extraction is checked against all
three of its users at once. The split itself then moves folders.

## What moves into X-App

X-App's [tracker plan](https://github.com/x-tech-laboratories/X-App/blob/main/docs/tracker-plan.md) names the modules.
In this repo they replace:

| X-App part | Replaces here |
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

1. **Docs.** This plan, the decisions and X-App's tracker plan.
2. **Into X-App, one part at a time.** Each part is an X-App pull request and release, then a pull request here that
   moves all three features onto it and deletes the copies, with the tests unchanged in what they check. Order:
   tracked items, then catalogues, then the library view, then item pages, search and merging, then importers,
   transfer and covers.
3. **Exports carry everything.** Each feature's export round-trips through an import into an empty database with
   nothing lost, as the data decision needs.
4. **The split.** X-Books and X-Games made with `x-app-new` and filled from this repo's history by `git filter-repo`,
   each with its own ports, token prefix, database file, Android app id, Nix package and NixOS module.
5. **X-Movies.** This repo renamed X-Movies, the books and games features and their plugins removed, the README
   pointing at the other two.
6. **Deployment.** The server's NixOS configuration runs the three services; each device's data moved by export and
   import.

## Open questions

- Ports and token prefixes for X-Books and X-Games; X-Movies keeps 7750 and 7751.
- Whether a plugin from the plugins folder written for X-Media-Tracker keeps loading in X-Movies, X-Books or X-Games
  (each checks the plugin's `app`).
