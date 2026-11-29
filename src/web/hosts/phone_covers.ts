// The phone's own work: it downloads the covers whose addresses changed into its synced files, as the server and the
// desktop daemon do, and looks again soon after each write.

import type { PhoneContext, PhoneServices } from "@x-tech-laboratories/x-app/app/web/android";

import { keep_fetching_covers } from "../../shared/covers.ts";

export function start_phone_covers(context: PhoneContext): PhoneServices {
  if (!context.files) return {};
  const fetching = keep_fetching_covers({ database: context.database, store: context.files, on_change: context.wrote });
  return { changed: () => fetching.soon() };
}
