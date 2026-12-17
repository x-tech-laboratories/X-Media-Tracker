// The daemon's services: the same as the server's.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { HostContext, HostServices } from "@x-tech-laboratories/x-app/app/services";

import { media_services, type MediaServicesOptions } from "../server/services.ts";

// ── Services ─────────────────────────────────────────────────────────────────

export function daemon_services(options: MediaServicesOptions = {}): (context: HostContext) => Promise<HostServices> {
  return media_services(options);
}
