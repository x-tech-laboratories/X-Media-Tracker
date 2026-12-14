// The library calls described for other programs: what each does and the arguments it takes.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { JsonSchema, MethodSpec } from "@x-tech-laboratories/x-app/api_spec";

import { id_of, step, text, transfer_input } from "../api_schemas.ts";
import { statuses } from "./model.ts";

// ── Shapes ───────────────────────────────────────────────────────────────────

const title_id: JsonSchema = { ...id_of("title"), description: 'The title\'s id, such as "tmdb:693134", as list_library gives it.' };

const media_type: JsonSchema = { type: "string", enum: ["movie", "show"], description: "Whether it is a movie or a TV show." };

const ranges: JsonSchema = {
  type: "array",
  description: "Runs of episodes, each a season and its first and last episode numbers; one episode is a run from it to itself.",
  items: {
    type: "object",
    properties: { season: { type: "integer", minimum: 1 }, from: { type: "integer", minimum: 1 }, to: { type: "integer", minimum: 1 } },
    required: ["season", "from", "to"],
  },
};

// ── Calls ────────────────────────────────────────────────────────────────────

export const library_api = {
  list_library: {
    description:
      "Lists every tracked movie and show, sorted by name, with its ids, status (planned, watching, watched or dropped), rating 1 to 10 or null, " +
      "genres, the collections it is in, and for shows the watched episodes as runs such as s01e01-e10; then every collection and collection group.",
    params: [],
  },
  get_title: {
    description: "Gives one tracked title as list_library does, or null when there is none with that id.",
    params: [{ name: "id", schema: title_id }],
  },
  search_tmdb: {
    description: "Searches TMDB for movies and shows by name, marking each result already tracked with its id here. Needs a TMDB key in Settings.",
    params: [
      { name: "query", schema: text("Words of the title, such as Dune.") },
      { name: "media_type", schema: { type: "string", enum: ["all", "movie", "show"], description: "Movies, shows, or both." } },
    ],
  },
  search_titles: {
    description:
      "Searches every movies and shows catalogue that is on, TMDB and any from the plugins folder, joining the same title found in two, and marks each result " +
      "already tracked with its id here. Each result has its ids (tmdb_id, imdb_id and other_ids, the ids from catalogues with no column of their own) and the " +
      "catalogues it came from; catalogues that failed or are left out are named with why.",
    params: [
      { name: "query", schema: text("Words of the title, such as Dune.") },
      { name: "media_type", schema: { type: "string", enum: ["all", "movie", "show"], description: "Movies, shows, or both." } },
    ],
  },
  lookup_title_details: {
    description: "Looks up a tracked title on TMDB: its overview, genres, runtime, cast, and for a show every season's episodes with their names, summaries and air dates.",
    params: [{ name: "id", schema: title_id }],
  },
  add_title: {
    description: "Adds a movie or show from TMDB by its TMDB id, with the default status from Settings; one already tracked only has its details refreshed. Gives back its id.",
    params: [
      { name: "media_type", schema: media_type },
      { name: "tmdb_id", schema: text("TMDB's id, such as 693134.") },
    ],
  },
  add_title_by_ids: {
    description:
      "Adds a movie or show by any ids the catalogues know it by, as search_titles gives them, filling in what every catalogue that knows it says, TMDB's " +
      "answer winning; one already tracked only has its details refreshed. Gives back its id.",
    params: [
      { name: "media_type", schema: media_type },
      {
        name: "ids",
        schema: {
          type: "object",
          description: 'Its ids, such as {"tmdb_id": "693134"} or {"other_ids": {"shelfdb": "7"}}; at least one.',
          properties: {
            tmdb_id: { type: "string" },
            imdb_id: { type: "string" },
            other_ids: { type: "object", description: "Ids from catalogues with no column of their own, by the source the catalogue names itself by.", additionalProperties: { type: "string" } },
          },
        },
      },
    ],
  },
  add_title_from_link: {
    description: "Adds a movie or show from a TMDB or IMDb link, or a bare IMDb id such as tt15239678. Gives back its id.",
    params: [{ name: "link", schema: text("Such as https://www.themoviedb.org/tv/95396-severance or https://www.imdb.com/title/tt15239678/.") }],
  },
  lookup_title_sources: {
    description:
      "Looks up what TMDB and any catalogue from the plugins folder that knows it say of a tracked title, each answer with the same field names as list_library gives a title: tmdb_id, imdb_id, media_type, name, year, overview, " +
      "poster_path, genres, runtime and total_episodes. Names each catalogue that could not answer. Use it to pick, field by field, what a title keeps through merge_titles.",
    params: [{ name: "id", schema: title_id }],
  },
  merge_titles: {
    description:
      "Merges tracked titles that are the same movie or show, such as one known only by its IMDb id and one by its TMDB id, into one: the title kept takes the " +
      "values given, gains every watched episode and collection of the others, and the others are removed; History can bring them back. Values are by " +
      "list_library's field names, such as tmdb_id, imdb_id, name, status, rating or last_watched, each from one of the titles or from lookup_title_sources; " +
      "a field left out stays as the kept title has it. An id another tracked title outside the merge already has is refused. With one id it only sets the values. " +
      "Gives back the title kept.",
    params: [
      { name: "ids", schema: { type: "array", items: { type: "string" }, description: "Every title to merge, the kept one among them, by its id as list_library gives it." } },
      { name: "keep", schema: { ...title_id, description: "The id of the title that stays." } },
      { name: "values", schema: { type: "object", description: 'The fields the kept title takes, by name, such as {"imdb_id": "tt11280740", "rating": 9}.' } },
    ],
  },
  remove_title: {
    description: "Removes a title from the library, with its watched episodes; History can bring it back.",
    params: [{ name: "id", schema: title_id }],
  },
  set_title_status: {
    description: "Sets a title's status; watched also sets the day last watched to today.",
    params: [
      { name: "id", schema: title_id },
      { name: "status", schema: { type: "string", enum: [...statuses], description: "The new status." } },
    ],
  },
  set_title_ids: {
    description:
      "Sets a tracked title's ids from catalogues the plugins folder adds, so a title they did not match can be pointed at the right one; then asks the " +
      "catalogues about it again. An id another tracked title already has is refused. The title keeps its own id, status, rating and watched episodes. Gives back the title.",
    params: [
      { name: "id", schema: title_id },
      {
        name: "ids",
        schema: {
          type: "object",
          properties: {
            other_ids: {
              type: "object",
              description:
                "Ids by the source list_folder_title_catalogs names, such as {\"shelfdb\": \"7\"}; an empty one clears it, and a source left out stays as it is.",
              additionalProperties: { type: "string" },
            },
          },
        },
      },
    ],
  },
  list_folder_title_catalogs: {
    description: "Lists the movie and show catalogues that plugins from the plugins folder add and that are on, each with the source its ids are kept under and its name.",
    params: [],
  },
  set_title_notes: {
    description: "Sets your own notes on a movie or show, in Markdown, replacing any before; empty clears them. Notes are kept apart from any review.",
    params: [
      { name: "id", schema: title_id },
      { name: "notes", schema: text("The notes' text, in Markdown.") },
    ],
  },
  set_title_rating: {
    description: "Rates a title 1 to 10, or clears its rating with null or 0.",
    params: [
      { name: "id", schema: title_id },
      { name: "rating", schema: { type: ["number", "null"], minimum: 0, maximum: 10, description: "1 to 10, or null for none." } },
    ],
  },
  set_episodes_watched: {
    description: "Marks runs of a show's episodes watched or not in one change, then sets its status from its progress: none is planned, some watching, all watched. Gives back the title.",
    params: [
      { name: "id", schema: title_id },
      { name: "ranges", schema: ranges },
      { name: "watched", schema: { type: "boolean", description: "True to mark them watched, false to unmark them." } },
      { name: "total_episodes", schema: { type: "integer", minimum: 0, description: "The show's count of aired episodes when known, else 0." } },
    ],
  },
  set_title_collections: {
    description: "Sets which collections a title is in, replacing the ones it was in.",
    params: [
      { name: "id", schema: title_id },
      { name: "collection_ids", schema: { type: "array", items: { type: "string" }, description: "Collection ids from list_library." } },
    ],
  },
  save_collection: {
    description: "Adds a collection, or renames or regroups the one with the id given; a name already in use, whatever its case, merges into that one. Gives back its id.",
    params: [
      {
        name: "collection",
        schema: {
          type: "object",
          properties: {
            id: text("The collection's id when changing it; leave out to add one."),
            name: text("Such as Marvel Cinematic Universe."),
            group_id: { type: ["string", "null"], description: "The group it is in, or null for none." },
          },
          required: ["name", "group_id"],
        },
      },
    ],
  },
  remove_collection: {
    description: "Removes a collection; its titles stay in the library.",
    params: [{ name: "id", schema: id_of("collection") }],
  },
  save_collection_group: {
    description: "Adds a collection group, such as Mood or Franchise, or renames the one with the id given. Gives back its id.",
    params: [
      {
        name: "group",
        schema: { type: "object", properties: { id: text("The group's id when renaming it; leave out to add one."), name: text("Such as Franchise.") }, required: ["name"] },
      },
    ],
  },
  remove_collection_group: {
    description: "Removes a collection group; its collections stay, in no group.",
    params: [{ name: "id", schema: id_of("collection group") }],
  },
  move_collection_group: {
    description: "Moves a collection group one place earlier or later in the Library's filters.",
    params: [
      { name: "id", schema: id_of("collection group") },
      { name: "step", schema: step },
    ],
  },
  refresh_library: {
    description: "Starts fetching every title's details from TMDB again in the background, filling in missing ids and episode counts and setting each show's status from its episodes; never changes a rating or unwatches an episode. Answers at once with the refresh's progress, or with the one already running; follow it with get_library_refresh.",
    params: [],
  },
  get_library_refresh: {
    description: "Shows the latest library refresh: running, done or failed, how many titles it has done out of how many, and once done its report of titles with new details, with a new status and not found on TMDB. State none means no refresh since the server started.",
    params: [],
  },
  export_library_json: {
    description:
      "Gives Movies & Series whole as an X-Media-Tracker export: every title with its status, rating, notes and ids, every watched episode, and the collections and collection groups, " +
      "each as a list of rows under tables. import_library_file reads it back.",
    params: [],
  },
  export_library_csv: {
    description: "Gives Movies & Series as one CSV file per table, by file name: titles.csv, episodes.csv, collection_groups.csv, collections.csv, title_collections.csv and covers.csv, the same rows export_library_json gives.",
    params: [],
  },
  import_library_file: {
    description:
      "Imports a Movies & Series export, JSON or CSV, never removing anything: new titles are added whole; a title already here, found by any id, gains its watched episodes, collections " +
      "and whatever it lacks. Answers how many were added, updated and unchanged, and lists as conflicts the titles whose status, rating, notes or last watched day the file says otherwise, " +
      "with the file's values, to settle through merge_titles with the title's own id. An item keeps its cover_file only when the file's covers table names it, whose images the page keeps first through the cover_files host table; otherwise its cover is downloaded again.",
    params: [{ name: "input", schema: transfer_input }],
  },
} satisfies Record<string, MethodSpec>;
