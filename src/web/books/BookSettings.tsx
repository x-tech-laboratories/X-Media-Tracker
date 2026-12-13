// The books' settings: a dialog for each source plugin, the catalogues with their settings and StoryGraph and
// LibraryThing with their import and export, how new books start, collections, how often new books are looked for and where alerts for them go, and the
// books' own import and export.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useState } from "react";
import { CommitInput, Segmented, Select, Switch } from "@x-tech-laboratories/x-app/web/react/controls";
import { confirm_dialog } from "@x-tech-laboratories/x-app/web/react/dialog";
import { SettingRow, type SettingsSection } from "@x-tech-laboratories/x-app/web/react/layout";
import { Loaded } from "@x-tech-laboratories/x-app/web/react/states";

import { calls, use_data } from "../api.ts";
import { PluginRows } from "../plugins.tsx";
import { SettingRows } from "@x-tech-laboratories/x-app/web/react/setting_rows";
import { books_shown } from "../../shared/books/shown.ts";
import type { FeatureSettingsProps } from "../features.tsx";
import { book_catalog_manifests, book_file_manifests } from "../../shared/books/manifests.ts";
import { book_status_labels, book_statuses, type BookCollection } from "../../shared/books/model.ts";
import { transfer_section } from "../transfer.tsx";
import { attempt } from "./actions.tsx";
import { book_merge } from "./merge.tsx";

// ── New books ────────────────────────────────────────────────────────────────

function NewBookSettings({ settings, set_setting }: FeatureSettingsProps) {
  return (
    <>
      <SettingRow label="Status for new books" hint="A book added by hand starts with this; an import takes its status from the file.">
        <Segmented
          label="Status for new books"
          choices={book_statuses.map((status) => ({ value: status, label: book_status_labels[status] }))}
          value={String(settings["books.default_status"]) as (typeof book_statuses)[number]}
          on_change={(status) => attempt(set_setting("books.default_status", status))}
        />
      </SettingRow>
      <SettingRow label="Imports replace ratings" hint="Off keeps a rating already set; on lets a StoryGraph or LibraryThing import's rating replace it.">
        <Switch label="Imports replace ratings" checked={settings["books.import_overwrite_ratings"] === true} on_change={(on) => set_setting("books.import_overwrite_ratings", on)} />
      </SettingRow>
    </>
  );
}

// ── Collections ──────────────────────────────────────────────────────────────

function CollectionRow({ collection }: { collection: BookCollection }) {
  return (
    <li className="collection-row">
      <CommitInput
        aria-label={`Name of ${collection.name}`}
        value={collection.name}
        on_commit={(event) => {
          const name = event.currentTarget.value.trim();
          if (name && name !== collection.name) attempt(calls().save_book_collection({ id: collection.id, name }));
        }}
      />
      <button
        type="button"
        aria-label={`Remove ${collection.name}`}
        onClick={() => confirm_dialog({ title: `Remove ${collection.name}?`, message: "Its books stay; they only leave this collection.", confirm_label: "Remove", danger: true, run: () => calls().remove_book_collection(collection.id) })}
      >
        ×
      </button>
    </li>
  );
}

function CollectionSettings() {
  const books = use_data((api) => api.list_books());
  const [name, set_name] = useState("");
  return (
    <Loaded resource={books}>
      {(loaded) => (
        <>
          <ul className="collection-list">
            {loaded.collections.map((collection) => (
              <CollectionRow key={collection.id} collection={collection} />
            ))}
          </ul>
          <form
            className="add-field"
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim()) attempt(calls().save_book_collection({ name: name.trim() }).then(() => set_name("")));
            }}
          >
            <input aria-label="New book collection" placeholder="New collection, such as Book club" value={name} onChange={(event) => set_name(event.currentTarget.value)} />
            <button type="submit">Add</button>
          </form>
        </>
      )}
    </Loaded>
  );
}

// ── Alerts ───────────────────────────────────────────────────────────────────

const channel_labels: [string, string][] = [
  ["none", "None, only in the app"],
  ["ntfy", "ntfy"],
  ["webhook", "Webhook"],
  ["mail", "Email"],
];

function AlertSettings(props: FeatureSettingsProps) {
  const { settings, set_setting } = props;
  const channel = String(settings["books.alerts_channel"]);
  return (
    <>
      <SettingRows specs={books_shown} keys={["books.release_check_hours"]} settings={settings} set_setting={set_setting} />
      <SettingRow label="Send alerts by" hint="The server sends one alert for each new book found. Books already announced when you follow someone fill Upcoming without an alert.">
        <Select label="Send alerts by" bare options={channel_labels} value={channel} on_change={(next) => attempt(set_setting("books.alerts_channel", next))} />
      </SettingRow>
      {channel === "ntfy" && <SettingRows specs={books_shown} keys={["books.alerts_ntfy_url", "books.alerts_ntfy_topic", "books.alerts_ntfy_token"]} settings={settings} set_setting={set_setting} />}
      {channel === "webhook" && <SettingRows specs={books_shown} keys={["books.alerts_webhook_url"]} settings={settings} set_setting={set_setting} />}
      {channel === "mail" && (
        <>
          <SettingRows specs={books_shown} keys={["books.alerts_mail_host", "books.alerts_mail_port", "books.alerts_mail_security", "books.alerts_mail_username", "books.alerts_mail_password", "books.alerts_mail_from", "books.alerts_mail_to"]} settings={settings} set_setting={set_setting} />
        </>
      )}
    </>
  );
}

// ── Sections ─────────────────────────────────────────────────────────────────

// One row a source, everything it needs in its dialog.
function SourceSettings(props: FeatureSettingsProps) {
  return (
    <>
      <PluginRows manifests={[...book_catalog_manifests, ...book_file_manifests]} {...props} />
    </>
  );
}

export function book_settings(props: FeatureSettingsProps): SettingsSection[] {
  return [
    { id: "book-sources", heading: "Sources", hint: "Each catalogue and source is a plugin: turn it off to leave it out. Open Library and BookBrainz need no key; Hardcover answers once its key is set; StoryGraph and LibraryThing travel through their export files.", content: <SourceSettings {...props} /> },
    { id: "books-view", heading: "Library view", content: <SettingRows specs={books_shown} keys={["books.grid_size"]} settings={props.settings} set_setting={props.set_setting} /> },
    { id: "new-books", heading: "New books", content: <NewBookSettings {...props} /> },
    { id: "book-collections", heading: "Book collections", hint: "Your own shelves, such as Book club or Favourites; a book can be in several.", content: <CollectionSettings /> },
    { id: "book-alerts", heading: "New books and alerts", content: <AlertSettings {...props} /> },
    transfer_section({
      name: "books",
      noun: "book",
      holds: "Every book with its status, rating, review, notes, progress and ids, every read and journal entry, the collections, the authors and series you follow, and your reading goals.",
      export_json: () => calls().export_books_json(),
      export_csv: () => calls().export_books_csv(),
      import_file: (input) => calls().import_books_file(input),
      merging: async () => ({ kind: book_merge, items: (await calls().list_books()).books }),
    }),
  ];
}
