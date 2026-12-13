// How Settings shows the books' plain settings rows: each one's label, hint and control, drawn by X-App's SettingRows.

import { shown, type SettingShow, type SettingSpec } from "@x-tech-laboratories/x-app/settings";

import { grid_size_shown } from "../media_grid_shown.ts";
import { books_setting_defaults } from "./settings.ts";

const rows: Record<string, { show: SettingShow }> = {
  "books.release_check_hours": shown("Look for new books every", { kind: "number", min: 1, unit: "hours" }, "The server and the desktop app look on this schedule; Upcoming's Check now looks at once."),
  "books.alerts_mail_port": shown("Mail port", { kind: "number", min: 1, max: 65535 }, "587 for STARTTLS, 465 for TLS."),
  "books.grid_size": grid_size_shown("How big each cover is in the library; smaller fits more to a row."),
  "books.alerts_ntfy_url": shown("ntfy server", { kind: "text", placeholder: "https://ntfy.sh" }, "The ntfy server, ntfy.sh unless you run your own."),
  "books.alerts_ntfy_topic": shown("ntfy topic", { kind: "secret", placeholder: "Such as my-books-8f3k" }, "Anyone who knows the topic can read it, so pick one hard to guess."),
  "books.alerts_ntfy_token": shown("ntfy access token", { kind: "secret", placeholder: "tk_…" }, "Only if the server asks for one."),
  "books.alerts_webhook_url": shown("Webhook address", { kind: "secret", placeholder: "https://…" }, "Gets a POST of JSON with the book's title, authors, series and release day."),
  "books.alerts_mail_host": shown("Mail server", { kind: "text", placeholder: "smtp.example.org" }, "The SMTP server that sends the alerts."),
  "books.alerts_mail_security": shown(
    "Mail security",
    {
      kind: "select",
      choices: [
        { value: "starttls", label: "STARTTLS" },
        { value: "tls", label: "TLS" },
        { value: "none", label: "None" },
      ],
    },
    "How the connection to the server is protected.",
  ),
  "books.alerts_mail_username": shown("Mail user name", { kind: "text" }, "Leave empty when the server needs no sign-in."),
  "books.alerts_mail_password": shown("Mail password", { kind: "secret", placeholder: "Password" }, "For the user name above."),
  "books.alerts_mail_from": shown("From", { kind: "text", placeholder: "books@example.org" }, "The sender's address."),
  "books.alerts_mail_to": shown("To", { kind: "text", placeholder: "me@example.org" }, "Where alerts go; separate several with commas."),
};

// Each row's spec with its default, which an emptied number goes back to.
export const books_shown: Record<string, SettingSpec> = Object.fromEntries(
  Object.entries(rows).map(([key, row]) => [key, { default: books_setting_defaults[key as keyof typeof books_setting_defaults], ...row }]),
);
