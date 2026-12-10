// Goals & stats: a year's reading goal and how far along it is against an even pace, then that year's totals and its
// dashboards, books and pages by month, ratings, formats and top genres to start with.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useState } from "react";
import { PageDashboardsHere } from "@x-tech-laboratories/x-app/app/web/page_dashboards";
import { NumberField } from "@x-tech-laboratories/x-app/web/react/controls";
import { PageHeading, Section, SettingRow, Stack, Tile, Tiles } from "@x-tech-laboratories/x-app/web/react/layout";
import { ProgressBar } from "@x-tech-laboratories/x-app/web/react/progress";
import { Loaded } from "@x-tech-laboratories/x-app/web/react/states";
import { today } from "@x-tech-laboratories/x-app/dates";

import { calls, use_data } from "../api.ts";
import { format_minutes, goal_pace } from "../../shared/books/model.ts";
import type { ReadingYear } from "../../shared/books/store.ts";
import { attempt } from "./actions.tsx";
import { ReadingYearShown } from "./goals_dashboard.tsx";

// ── Goal and stats ───────────────────────────────────────────────────────────

function Goal({ year, reading }: { year: number; reading: ReadingYear }) {
  const { goal, stats } = reading;
  const pace = goal ? goal_pace(goal, year, today()) : 0;
  const ahead = stats.finished - pace;
  return (
    <Section title="Goal">
      <SettingRow label={`Books to finish in ${year}`} hint="Every finished read counts, a book read twice twice.">
        <NumberField label={`Books to finish in ${year}`} bare min={0} unit="books" value={goal} on_change={(target) => attempt(calls().set_reading_goal(year, target))} />
      </SettingRow>
      {goal !== null && (
        <ProgressBar
          label="Reading goal"
          value={Math.min(stats.finished, goal)}
          max={goal}
          detail={`${stats.finished} of ${goal} books${pace ? `, ${ahead >= 0 ? `${ahead} ahead of` : `${-ahead} behind`} an even pace` : ""}`}
        />
      )}
    </Section>
  );
}

function Stats({ reading }: { reading: ReadingYear }) {
  const { stats } = reading;
  return (
    <>
      <Tiles>
        <Tile label="Books finished" value={stats.finished} />
        <Tile label="Pages" value={stats.pages.toLocaleString()} />
        <Tile label="Listened" value={stats.audio_minutes ? format_minutes(stats.audio_minutes) : "—"} />
        <Tile label="Average rating" value={stats.average_rating ? `★ ${stats.average_rating.toFixed(1)}` : "—"} />
        <Tile label="Did not finish" value={stats.dnf} />
      </Tiles>
      <ReadingYearShown.Provider value={reading}>
        <PageDashboardsHere />
      </ReadingYearShown.Provider>
    </>
  );
}

export function GoalsView() {
  const [year, set_year] = useState(Number(today().slice(0, 4)));
  const reading = use_data((api) => api.get_reading_year(year), [year]);
  return (
    <div className="books-page">
      <Stack>
        <PageHeading
          title={`Reading in ${year}`}
          actions={
            <>
              <button type="button" className="icon" aria-label="The year before" onClick={() => set_year(year - 1)}>
                ‹
              </button>
              <button type="button" className="icon" aria-label="The year after" onClick={() => set_year(year + 1)}>
                ›
              </button>
            </>
          }
        />
        <Loaded resource={reading}>
          {(loaded) => (
            <>
              <Goal year={year} reading={loaded} />
              <Stats reading={loaded} />
            </>
          )}
        </Loaded>
      </Stack>
    </div>
  );
}
