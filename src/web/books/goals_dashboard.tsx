// Goals & stats' dashboards: the chosen year's books and pages by month, ratings, formats and top genres as ready-made
// cards, and every read as rows a chart card measures, with those five cards as the dashboard they start with.

// ── Imports ──────────────────────────────────────────────────────────────────

import { createContext, useContext, type ReactNode } from "react";
import type { Dashboard, DataRow, DataSet } from "@x-tech-laboratories/x-app/dashboard";
import type { PageDashboard } from "@x-tech-laboratories/x-app/app/web/page_dashboards";
import { BarChart, Donut } from "@x-tech-laboratories/x-app/web/react/charts";
import type { ReadyCardKind } from "@x-tech-laboratories/x-app/web/react/dashboard";

import { calls } from "../api.ts";
import { book_format_labels, is_book_format, type LibraryBook } from "../../shared/books/model.ts";
import type { ReadingYear } from "../../shared/books/store.ts";

// ── The chosen year ──────────────────────────────────────────────────────────

// The year Goals & stats shows, which its ready-made cards draw; none outside the page.
export const ReadingYearShown = createContext<ReadingYear | null>(null);

// ── Ready-made cards ─────────────────────────────────────────────────────────

const month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const series_colors = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)", "var(--series-6)"];

const whole = (value: number) => String(Math.round(value));

function YearCard({ draw }: { draw: (reading: ReadingYear) => ReactNode }) {
  const reading = useContext(ReadingYearShown);
  return reading ? <>{draw(reading)}</> : <p className="muted">Shown on Goals & stats.</p>;
}

function format_parts({ stats }: ReadingYear) {
  return Object.entries(stats.formats).map(([format, count], index) => ({ label: is_book_format(format) && format ? book_format_labels[format] : "Not said", value: count, color: series_colors[index % series_colors.length]! }));
}

export const goals_ready_cards: ReadyCardKind[] = [
  {
    name: "books_by_month",
    label: "Books by month",
    render: () => <YearCard draw={({ stats }) => <BarChart title="Books finished by month" bars={stats.books_by_month.map((value, index) => ({ label: month_names[index]!, value, color: "var(--series-1)" }))} format={whole} />} />,
  },
  {
    name: "pages_by_month",
    label: "Pages by month",
    render: () => <YearCard draw={({ stats }) => <BarChart title="Pages read by month" bars={stats.pages_by_month.map((value, index) => ({ label: month_names[index]!, value, color: "var(--series-3)" }))} format={whole} />} />,
  },
  {
    name: "ratings",
    label: "Ratings",
    render: () => <YearCard draw={({ stats }) => <BarChart title="Ratings given" bars={Array.from({ length: 10 }, (_, index) => ({ label: `★ ${index + 1}`, value: stats.ratings[index + 1] ?? 0, color: "var(--series-2)" }))} format={whole} />} />,
  },
  {
    name: "formats",
    label: "Formats",
    render: () => <YearCard draw={(reading) => <Donut title="Formats read" parts={format_parts(reading)} center={String(reading.stats.finished)} center_label="books" message="No books finished this year." />} />,
  },
  {
    name: "genres",
    label: "Top genres",
    render: () => (
      <YearCard
        draw={({ stats }) =>
          stats.genres.length > 0 ? <BarChart title="Top genres" bars={stats.genres.map(([genre, count]) => ({ label: genre, value: count, color: "var(--series-4)" }))} format={whole} /> : <p className="muted">No genres among this year's books.</p>
        }
      />
    ),
  },
];

// ── Data set ─────────────────────────────────────────────────────────────────

export const reads_set: DataSet = {
  id: "reads",
  label: "Reads",
  time_field: "finished",
  fields: [
    { id: "finished", label: "Finished", kind: "time", clock: "seconds" },
    { id: "outcome", label: "Outcome", kind: "text", order: ["Finished", "Did not finish"], colors: { Finished: "var(--status-success)", "Did not finish": "var(--status-danger)" } },
    { id: "title", label: "Book", kind: "text" },
    { id: "format", label: "Format", kind: "text" },
    { id: "genre", label: "First genre", kind: "text" },
    { id: "rating", label: "Rating", kind: "number", format: whole },
    { id: "pages", label: "Pages", kind: "number", format: whole },
  ],
};

// Each finished or given-up read of a book as a row, on the day it ended, on this device's clock.
export function read_rows(book: LibraryBook): DataRow[] {
  return book.reads.flatMap((read) => {
    const [year, month, day] = read.finished_on.split("-").map(Number);
    if (!year || !month || !day) return [];
    const format = read.format || book.format;
    return [
      {
        finished: new Date(year, month - 1, day).getTime() / 1000,
        outcome: read.dnf ? "Did not finish" : "Finished",
        title: book.title,
        format: is_book_format(format) && format ? book_format_labels[format] : "Not said",
        genre: book.genres.split(",")[0]?.trim() || "None",
        rating: book.rating ?? null,
        pages: format === "audiobook" ? 0 : book.pages,
      },
    ];
  });
}

// ── Dashboard ────────────────────────────────────────────────────────────────

export function goals_dashboard(): Dashboard {
  const cards = goals_ready_cards.map((kind) => ({ id: kind.name, kind: "ready" as const, name: kind.name }));
  return {
    id: "goals",
    name: "Stats",
    cards,
    places: [
      { id: "books_by_month", x: 0, y: 0, w: 6, h: 6 },
      { id: "pages_by_month", x: 6, y: 0, w: 6, h: 6 },
      { id: "ratings", x: 0, y: 6, w: 6, h: 6 },
      { id: "formats", x: 6, y: 6, w: 6, h: 6 },
      { id: "genres", x: 0, y: 12, w: 12, h: 6 },
    ],
  };
}

export const goals_page_dashboard: PageDashboard = {
  data_sources: [{ ...reads_set, load: async () => (await calls().list_books()).books.flatMap(read_rows) }],
  ready_cards: goals_ready_cards,
  initial: goals_dashboard,
  place: "inline",
};
