# X-Movies

<a href="https://liberapay.com/BeatLink/donate"><img alt="Donate using Liberapay" src="https://liberapay.com/assets/widgets/donate.svg"></a> <a href="https://ko-fi.com/I4V52ANK6N"><img alt="Support me on Ko-fi" src="https://ko-fi.com/img/githubbutton_sm.svg"></a>

Movies and TV shows: what you plan to watch, are in the middle of, have watched or dropped, with ratings, every episode
ticked off, and your own collections. It runs as a web page served by your own server, as a desktop app and as an Android app; the desktop and Android apps keep their own copy of
the library, work offline, and sync with the server whenever it can be reached. It is the X-Tech port of the Trilium
Media Tracker add-on.

> [!IMPORTANT]
> **X-Movies was X-Media-Tracker**, which also tracked books and games. Books and Games now have their own apps,
> [X-Books](https://github.com/x-tech-laboratories/X-Books) and [X-Games](https://github.com/x-tech-laboratories/X-Games).
> X-Movies is a new install with its own database, so nothing carries over by itself. **Before replacing
> X-Media-Tracker**, export from it Movies & Series, Books and Games (each one's **Settings → Import and export → Export
> JSON**), then import each file into X-Movies, X-Books and X-Games. Their imports read X-Media-Tracker's exports,
> covers included. Settings, plugin keys and linked devices are set up again by hand, and tokens start `xv_` now.

The sidebar has **Movies & Series**, with its search in the top bar and its settings, then **History**.

### Movies & Series

- **Library:** every title as a poster or a table row, narrowed by type, status, genre and each collection group, each
  choice showing how many titles it would leave; sorted by name, last watched, release, rating, when added or progress,
  and optionally grouped under headings by status, type, collection, genre, year or rating; the posters small, medium or
  large as set in Settings.
- **A title's page:** status, rating, collections, your notes in rich text, TMDB's overview and cast, and for a show every season's episodes to
  tick off one at a time, the rest of a season, or the whole show at once. A show's status follows its episodes.
- **Search:** the bar at the top searches your library and TMDB at once, each TMDB result added with a button; a pasted
  TMDB or IMDb link is added at once.
- **Collections:** yours, a title in as many as you like, sorted into groups such as Mood or Franchise, each group its
  own filter on the Library.
- **Refresh:** fetches every title's details from TMDB again and settles each show's status; it never changes a rating
  or unwatches an episode.
- **Import:** from Trakt and Stremio, each a bundled plugin, by hand or on a schedule; one way and additive.

TMDB supplies search, posters, episode lists and details, and needs a free API key from
[themoviedb.org/settings/api](https://www.themoviedb.org/settings/api), set under **Settings → Movies & Series → TMDB**.


## Running it

```sh
nix-shell nix/shell.nix   # Node 24 and an Electron that runs on NixOS
npm install
npm run hash-password -- admin dev-data/password.hash  # an admin in dev-data/password.hash, which the dev server reads
npm run dev:server        # the server on http://127.0.0.1:7750, with the data in dev-data/
npm run dev:web           # the page with live reload, reaching that server
npm run dev               # the desktop app, with its profile in dev-data/desktop
```

`npm run build` type-checks and builds the page into `out/web`; `npm start` serves it. `npm run build:desktop` builds
the desktop app into `out/`, and `npm run build:android` builds the phone's page and makes or updates the Capacitor
project in `android/`, which is not kept in git (build the app itself in `nix develop ./nix#android` with
`cd android && ./gradlew assembleDebug`). `npm run dist` builds the AppImage and Flatpak bundle. `npm run icons` draws
every icon again from `resources/icon.svg`.

## Configuration

The server reads a JSON file named by `X_MOVIES_CONFIG`; `config.example.json` is the complete default:

| Field            | Means                                                     |
| ---------------- | --------------------------------------------------------- |
| `database`       | the SQLite file, made if missing                          |
| `backups_folder` | where the server's backups are kept                       |
| `plugins_folder` | the plugins installed on the server; none without it      |
| `sync_address`   | where devices reach the server's sync, ending in `/api/`  |

The address and port come from `X_MOVIES_HOST` and `X_MOVIES_PORT` (or `--host` and `--port`),
127.0.0.1:7750 unless set. The admins are read from the accounts file `X_MOVIES_PASSWORD_HASH_FILE` names, one
`name:hash` line each; `npm run hash-password -- <name> <file>` adds one or changes their password.
`x-movies --help` lists every option.

## Importing from Trakt and Stremio

**Settings → Movies & Series → Sources** has a row for each source plugin, whose dialog signs in and imports. Imports only add and merge: a title is
matched on any shared id (TMDB, IMDb or Trakt), episodes are merged and never unwatched, and status and rating are kept
unless **Settings → Movies & Series → New titles** and the import settings say otherwise. Nothing is ever written to Stremio.

- **Trakt:** make an API app at [trakt.tv/oauth/applications](https://trakt.tv/oauth/applications) with
  `urn:ietf:wg:oauth:2.0:oob` as its redirect address, save its Client ID and Secret, then **Sign in to Trakt** and enter
  the code it shows at Trakt's address. **Import from Trakt** brings in watched movies and every watched episode.
- **Leaving Trakt:** **Archive everything** reads every list Trakt holds (watched, full history with each watch's time,
  ratings, watchlist, collection) and keeps Trakt's answers whole, then imports what was watched and the ratings of
  titles already here. It names any list that failed; delete nothing while one did. **Export** saves an archive as a
  file. **Compare with Trakt** shows Trakt's whole history beside the library: **Import** brings in one watch the library
  lacks, and **Remove from Trakt** deletes one watch from Trakt by its history id, refused unless the library holds it.
  Trakt has no undo.
- **Stremio:** sign in with the account's email and password; the password is sent once for a key and kept nowhere.
  Stremio keeps only where each show is up to, so a show's episodes up to the one last played count as watched.

Each source's dialog turns it on or off and sets it to import automatically; **Settings → Movies & Series → Automatic
imports** sets the hours between runs of all of them (6 unless set). The server and the desktop app check hourly; the last
run syncs, so they do not both run it, and a failing source still counts as a run.

## Plugins

Every source and catalogue is a plugin bundled with the app, one per service, on the X-App plugin host: TMDB, Trakt
and Stremio. Each has a side in the store, which provides its catalogue or importer, and a side in the page, a row on
the Plugins page whose dialog holds its switch, its settings and its panel. Keys are secret settings, never shown to other programs. On or off and their
settings are synced like any other setting, so a plugin turned off on one device is off everywhere, and its calls
refuse while it is off.

More plugins can be installed in a plugins folder: `plugins/` beside the server's database, or in the desktop app's
profile folder; the Android app loads none. They are listed under **Settings → Plugins** after a restart. A plugin from
the folder runs with the app's full rights and is not sandboxed, so install only ones you trust. To serve their page
side, the page allows `data:` scripts. [docs/plugins.md](docs/plugins.md) explains how to write one. Plugins run
with the app's full rights; only bundled plugins are loaded.

## Signing in

An install has one owner and no other users. A browser signs in with the owner's password alone, from the file
`X_MOVIES_PASSWORD_HASH_FILE` names, which `npm run hash-password -- <file>` writes after asking for the password
rather than taking it on the command line; an older accounts file with several lines signs in with the first. Unless
"Keep me signed in" is ticked, the session ends when the browser closes; ticked, it lasts until it is signed out from
**Your account**. There the owner changes the password, turns on a second factor, sees where they are signed in and
makes tokens.

## Sync

Every copy of the library is a peer of the others: the server, each desktop app and each phone, syncing over
[js-libp2p](https://libp2p.io) through X-App. Link two of them once: press **Link a device** under **Settings → Sync**
on either one, pick the other from the devices found on the network (or type its address), and check that both show
the same code before accepting on both. The two copies merge, and the newest change to each value wins. After that,
changes go both ways within seconds, a device that is offline catches up once it is back, and each device passes on
what it took from the others. A title's id is its strongest id, so a title added on two devices stays one.

A computer or server syncs on port **27751**, TCP for computers and UDP for phones, which a firewall must let in; it was
7751 before. Old and new versions do not sync with each other, so update every device together.

### The desktop app and its daemon

The desktop app is a window onto a daemon that holds the library, its covers, plugins, sync, scheduled imports and
backups. "This computer" is a daemon the window starts on its own Unix socket
(`$XDG_RUNTIME_DIR/x-movies/daemon.sock`). It keeps running with the window closed unless **Settings → Desktop
app → Keep running in the background** is off, and starts at login unless **Start at login** is off. **Quit completely**
stops it too. `x-movies-desktop --daemon` starts only the daemon.

**Daemon settings**, folded at the end of Settings, choose which daemon the window works on: this computer's, or
another at its https address, signed in once with its owner's password. The window then shows that daemon's library,
covers and plugins. They also say whether web pages on other devices may reach this computer's daemon, always over
https. None of it changes sync between devices.

### Covers

Every device keeps every poster whole, so the library shows them offline. Whichever device or server first
sees a new or changed poster address downloads the image, and sync carries it to the others. A refresh that finds a new
address takes the image again. Posters are kept at TMDB's w780 width unless **Settings → Movies & Series → Kept poster
size** says otherwise; changing it downloads every poster again. Covers are not in the backups, since they can be taken
again. The server keeps them in a `covers` folder beside its database, the desktop app in its profile folder, and the
phone in its own storage.

## Backups

Every copy of the library backs itself up: daily by default, keeping the last 14, and always before a restore, before
a sync takes the other copy, and before an upgrade changes the database. **Settings → Backups** takes one by hand, sets
the schedule and lists every backup to restore or delete. The schedule belongs to that device or server and is never
synced. The desktop keeps them in `backups/` beside its database, Android in a folder you pick, and the server in
`backups_folder`, where only an admin sees them.

## Import and export

**Settings → Movies & Series → Import and export** has **Export JSON**, which saves the titles, watched episodes,
collections and their groups in one file, and **Export CSV**, which saves a zip with one CSV file per table, such as
`titles.csv`, `episodes.csv` and `collections.csv`. A JSON export made on the server or the desktop app carries every
kept poster too; otherwise posters are fetched again from their addresses.

**Import…** reads a JSON export, a CSV zip, or its CSV files picked together, and never removes anything. New titles are
added whole. A title already here, found by any id, gains the file's episodes and collections and any field it has
empty. Where the file says otherwise of what is yours, such as a status, rating or notes, the merge window opens for
each such title in turn, with the file as a column: pick what it keeps and **Save**, **Skip** it, or **Skip the rest**.
A Books or Games export from an earlier version is refused; import it into X-Books or X-Games instead.
`export_library_json`, `import_library_file` and the rest do the same through the API and MCP, answering the titles to
settle with `merge_titles`.

**Settings → General → Import and export** saves every setting as one JSON file, and reads one back. Keys and tokens for
other services are left out unless **Include keys and tokens** is on; an import keeps the value of any setting the file
leaves out, so keys set here stay. Through MCP, `export_settings` always leaves keys and tokens out.

## Merging

**Merge…** on a title's page opens the merge window: the title as each tracked copy of it and each catalogue knows it,
side by side, one row per field. Click the value each field keeps; **Prefer** makes one column win every field left
alone, a field the preferred column lacks comes from the first column that has it, and **Keep all** joins lists such as
genres. **Other tracked copies** offers titles that look like the same one, such as a film imported from Trakt and
added again from TMDB, or finds one by name; once added, **Yours** compares your status, rating, notes and the rest,
and **Keep** picks the copy that stays. Merging moves every watched episode and collection into it and removes the
others; History can bring them back. With no other copy, it only picks the title's details from the catalogues.
`merge_titles` does the same through the API and MCP.

## History

Every change to a title (its watched episodes and collections included) and to a collection is kept as a version,
whichever device, page, API call or MCP tool made it. **History** in the sidebar lists the latest changes; any version
can be restored, and a removed title brought back with its episodes. Versions sync. Changes older than
**Settings → General → History** (180 days unless set) are pruned, each item keeping its latest.

Collection groups are left out: a group is a heading for collections, and removing one keeps its collections. Trakt
archives are left out too: each is a copy of Trakt's answers, never edited.

## Other programs: the API and MCP

Every call the page makes is open to other programs on the server, behind a token made on **Your account** and sent as
`Authorization: Bearer <token>`:

- **API:** `POST /api/call/<method>` with the arguments as a JSON list in order, or by name as a JSON object.
  `GET /api/openapi.json` describes every call.
- **MCP:** `/api/mcp` serves every call as a tool over streamable HTTP, the calls that only read marked read-only:

  ```sh
  claude mcp add --transport http x-movies https://<server>/api/mcp --header "Authorization: Bearer <token>"
  ```

The TMDB key, the Trakt secret and tokens and the Stremio key are left out of what MCP reads.

## NixOS

```nix
inputs.x-movies.url = "github:x-tech-laboratories/X-Movies?dir=nix";

imports = [ x-movies.nixosModules.default ];
services.x-movies = {
  enable = true;
  adminsFile = "/etc/x-movies/password-hash";   # the owner's password hash
  openFirewall = true;   # the web UI's port, and syncPort (27751) on TCP and UDP
};
```

`syncPort` moves the sync port.

The flake lives in `nix/`, so the input needs `?dir=nix`. The module is X-App's: `adminsFile` was `passwordHashFile`,
which still works with a warning. The server keeps its plugins in `plugins/` beside its data. `packages.default` is
the server and `packages.desktop` the desktop app.

## Layout

```
src/
  server/    main.ts on X-App's run_server, and the services the server and the daemon share
  daemon/    main.ts on X-App's run_daemon, with the services the server runs
  main/      the window, one call to X-App's run_desktop
  preload/   the desktop page's bridge, one call to X-App's run_preload
  web/       the React page on X-App's render_app, one folder per feature
  shared/    the store every host runs (store.ts is the define_app), one folder per feature
tests/       one *.test.ts per behaviour
config/      the TypeScript, Vite, Electron, Vitest and electron-builder configs, each from X-App's presets
docs/        architecture.md, plugins.md, decisions.md, split.md
nix/         the flake on X-App's Nix lib: app.nix, flake.nix, shell.nix
```

## Credits

X-Movies is built on these services and the people who keep them:

- [TMDB](https://www.themoviedb.org/): film and TV details and images. This product uses the TMDB API but is not
  endorsed or certified by TMDB.
- [Trakt](https://trakt.tv/) and [Stremio](https://www.stremio.com/): watch history imported from each.

None of them endorse this app. The names are their owners' trademarks.

## License

GPL-3.0-or-later.
