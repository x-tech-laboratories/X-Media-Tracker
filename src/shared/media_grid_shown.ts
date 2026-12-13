// How Settings shows a library's grid size, shared by the films, books and games libraries.

import { shown, type SettingShow } from "@x-tech-laboratories/x-app/settings";

// A grid size setting's row, its hint naming what the grid shows.
export function grid_size_shown(hint: string): { show: SettingShow } {
  return shown(
    "Grid size",
    {
      kind: "segmented",
      choices: [
        { value: "small", label: "Small" },
        { value: "medium", label: "Medium" },
        { value: "large", label: "Large" },
      ],
    },
    hint,
  );
}
