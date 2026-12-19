# Decisions

What has been decided about X-Movies (X-Media-Tracker until the split), why, and what was ruled out. A decision changes only by a new entry that
says what replaced it and why.

## X-Media-Tracker splits into X-Movies, X-Books and X-Games

Decided 2026-12-13, the user's choice. Movies & Series, Books and Games become three apps, each with its own repo,
database, ports, Android app and NixOS service. Everything more than one of them uses moves into X-App: the library's
grid and table, filters with counts, collections, statuses, merging, catalogue search and joining, importers and the
plugin contracts. [split.md](split.md) is the plan.

**Why.** The three features already share no code with one another: no file in `library`, `books` or `games` imports
another, and the app gives each its own sidebar section, search, settings and catalogues. What they do share is a copy
of the same layer written three times (collections, faceted filters, sorting, status menus, export, catalogue joining),
which drifts as each changes. Moving that layer into X-App removes the copies, and three apps are then honest about what
the code already is.

**The domains are different (added 2026-12-19, the user's reason).** Books, games and films sat in one app only because
all three were being tracked, and tracking is not a domain. A domain is one thing a person sets out to do
([One domain, one app](https://x-tech-laboratories.github.io/guidelines/consolidation/)): read a book, play a game,
watch a film. Each app is meant to grow into the media centre for its subject: X-Books reads books, X-Games launches
games as Lutris does, and X-Movies plays films and series. Tracking stays inside each app, so no tracker sits beside a
player.

**Ruled out.**

- Keeping one app and only extracting the shared layer into it, which leaves three apps behind one name.
- A cross-media library in one app; nothing asks for it.

## The apps are named X-Movies, X-Books and X-Games

Decided 2026-12-13, the user's choice. X-Media-Tracker is renamed X-Movies, since Movies & Series is its first feature
(still `library` in the code), so the repo keeps its history, issues and links. X-Books and X-Games are new repos, each
starting from this repo's history filtered to its own files with `git filter-repo`.

**Ruled out.** Three new repos with X-Media-Tracker archived, which drops its issues and history from the movies app.

## Data moves to the new apps by export and import

Decided 2026-12-13, the user's choice. Each device's data leaves X-Media-Tracker through its export and goes into each
new app through that app's import, by hand. No app reads an old `media.db` by itself.

**Why.** It needs no migration code that runs once and is then dead weight in three apps.

**So.** Before the split, each feature's export must carry everything its new app needs: episodes, reads, the reading
journal, follows and the releases found, goals, collections with their groups, `other_ids` and covers. Each new app's
import reads that export in full.

**Ruled out.** Each app adopting its own tables from an old `media.db` on first start, keeping ids and sync stamps.

## Catalogue clients are each app's plugins

Decided 2026-12-13, the user's choice. Every catalogue client stays a bundled plugin of the app it serves: TMDB in
X-Movies; BookBrainz, Open Library, Hardcover and Wattpad in X-Books; RAWG, IGDB, MobyGames, Giant Bomb, TheGamesDB,
GOG, SteamGridDB, Wikidata, Steam, itch.io and Epic in X-Games. X-App holds only the machinery they plug into: the
catalogue contract a plugin provides, searching every catalogue at once and joining the same item by shared ids,
filling what one catalogue lacks from the next, paced requests and pasted links.

**Ruled out.** Moving the clients themselves into X-App under `catalogs/*`. An app that wants another's catalogue, such
as X-Stream wanting TMDB, takes that plugin.

## The split comes first; the shared layer moves into X-App after it

Decided 2026-12-14, the user's choice. Replaces the order in the first version of [split.md](split.md), where the shared
layer moved into X-App before the split.

X-Movies, X-Books and X-Games are split out now, each keeping its own copy of the tracked-item layer. The layer then
moves into X-App through X-App's low-code plan and its
[inventory](https://github.com/x-tech-laboratories/X-App/blob/main/docs/low-code-inventory.md), as field types, views
and actions, each pull request moving all three apps.

**Why.** X-App's low-code plan, decided the same week, brings a capability in by kind, merged from every app's variant
and starting from the best one, and moves stored data only after the entity layer is proven. Modules shaped around this
app alone would be replaced by it, and waiting for it would hold the split back. The split needs nothing from X-App.

**Ruled out.** X-App's `tracker/*` modules first, as first planned. Consolidating first on the low-code path. Until
the layer moves, a fix to it lands in three repos.

## X-Books and X-Games get ports 7810 and 7820, and tokens xk_ and xg_

Decided 2026-12-14, the user's choice. X-Books serves on 7810 with its desktop sync on 7811, and its tokens start
`xk_`; X-Games serves on 7820 and 7821, with tokens starting `xg_`. X-Movies keeps 7750 and 7751.

**Why.** The X-apps' ports go up in tens, and 7800 is X-Music's and `x-app-new`'s default, so 7810 and 7820 are the
next free ones. `xb` would read as Books but is X-Backups' prefix.

**Ruled out.** `xb` for X-Books.

## Books and Games are cut out of X-Media-Tracker

Done 2026-12-17, as the split decided. Books now live in
[x-tech-laboratories/X-Books](https://github.com/x-tech-laboratories/X-Books) and Games in
[x-tech-laboratories/X-Games](https://github.com/x-tech-laboratories/X-Games); this app keeps Movies & Series alone:
titles and episodes, a show's status from its episodes, the TMDB plugin, and the Trakt and Stremio importers on the
sources schedule. The books and games code, the book alerts, the daemon's Steam and Lutris readers and their
`steam_files` and `launchers` host tables are gone; the Plugins page keeps only the movie and series sources.

This version can no longer export Books or Games, so the README asks for them to be exported before updating. Its
Movies import refuses a Books or Games export by its kind rather than reading part of it.

**Ruled out.** Renaming to X-Movies in the same step, before the user chose the new identity.

## X-Movies gets an identity of its own

Decided 2026-12-17, the user's choice. With Books and Games gone the app becomes X-Movies everywhere: id `x-movies`,
env prefix `X_MOVIES`, database `movies.db` with backups `movies-<time>.db`, tokens `xv_`, plugin ids `x-movies.*`,
Android id `com.xtechlaboratories.xmovies`, and the NixOS service `services.x-movies`. Ports stay 7750 and 27751. Its
import reads X-Movies exports and X-Media-Tracker's Movies & Series exports.

**Why.** The same shape as X-Books and X-Games: a new install with its own file and nothing left over from the books
and games tables, and `xf` was also X-Fitness's and X-Dev's prefix. `xm` is taken and `xt` is X-App's default, so `xv`
(video).

**Cost.** Movies move by export and import too, like Books and Games; settings, plugin keys and linked devices are set
up again, old `xf_` tokens stop working, and the phone app is a new install.

**Ruled out.** Keeping X-Media-Tracker's identity, which would have kept movies in place but left the books and games
tables and the `xf` clash behind.

## TMDB and Trakt ids carry the media type

Decided 2026-12-18, the user's choice. TMDB and Trakt number movies and shows separately, so a movie and a show can
share a number: *Diary of a Wimpy Kid* (movie) and *Young Justice* (show) are both TMDB 33217. A title's key now names
its type (`tmdb:movie:33217`, `tmdb:show:33217`, likewise `trakt:`), and a TMDB or Trakt id matches only a title of the
same type, in imports, sources, search and merging. IMDb ids are one numbering for both and still match across types.
An import keeps the id a title has in the file, so a library carried from one install to another keeps its ids.

**Why.** Matching by the number alone made the move from X-Media-Tracker fold the movie into the show, and X-Media-Tracker
had already given the movie the show's episodes.

**Cost.** Titles added before this keep their `tmdb:<n>` or `trakt:<n>` ids. Rewriting them would rename synced rows,
which other devices would see as removed and added again. An old id is still found by its TMDB or Trakt column and its
type, so nothing is added twice once devices have synced.

**Ruled out.** A migration that renames every title's id, for the sync reason above.

