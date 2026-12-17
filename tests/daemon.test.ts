import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:http";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { call_daemon, follow_daemon_events, is_answering } from "@x-tech-laboratories/x-app/local_daemon";
import { folder_file_store } from "@x-tech-laboratories/x-app/node_file_store";
import { put_file } from "@x-tech-laboratories/x-app/sync_files";

import { start_daemon, type Daemon, type DaemonOptions } from "@x-tech-laboratories/x-app/app/daemon";

import { daemon_services } from "../src/daemon/services.ts";
import { app } from "../src/shared/store.ts";

// ============================================================================
// Helpers
// ============================================================================

let folder: string;
let socket_path: string;
const running: Daemon[] = [];

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "x-media-tracker-daemon-"));
  socket_path = join(folder, "daemon.sock");
});

afterEach(async () => {
  for (const daemon of running.splice(0)) await daemon.shut_down();
  rmSync(folder, { recursive: true, force: true });
});

// A daemon on a throwaway database and socket, with no schedules reaching the network and a free port for other devices.
async function start(options: Partial<DaemonOptions> & { schedules?: boolean } = {}): Promise<Daemon> {
  const { schedules = false, ...rest } = options;
  const daemon = await start_daemon(app, { database_path: join(folder, "media.db"), socket_path, on_stopped: () => undefined, default_peer_port: 0, declared_file: join(folder, "declared.json"), services: daemon_services({ schedules }), ...rest });
  running.push(daemon!);
  return daemon!;
}

async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  for (let tries = 0; tries < 1200 && !(await check()); tries++) await new Promise((resolve) => setTimeout(resolve, 50));
}

// A GET over the daemon's socket, as the window's cover scheme would make one.
function get_over_socket(path: string): Promise<{ status: number; bytes: number[] }> {
  return new Promise((resolve, reject) => {
    const sent = request({ socketPath: socket_path, path, method: "GET" }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, bytes: Array.from(Buffer.concat(chunks)) }));
    });
    sent.on("error", reject);
    sent.end();
  });
}

// ============================================================================
// Daemon
// ============================================================================

// Opening a new store runs every migration, which takes a while on a busy machine.
describe("daemon", { timeout: 120_000 }, () => {
  it("answers the page's calls on its socket, as the server does", async () => {
    await start();

    await call_daemon(socket_path, "/api/call/save_collection_group", [{ name: "Mood" }]);

    expect(await call_daemon(socket_path, "/api/call/list_library", [])).toMatchObject({ groups: [expect.objectContaining({ name: "Mood" })] });
  });

  it("takes a call's arguments by name too, and refuses a body that is neither a list nor an object", async () => {
    await start();

    await call_daemon(socket_path, "/api/call/set_setting", { key: "history_days", value: 30 } as never);

    expect(await call_daemon(socket_path, "/api/call/get_settings", [])).toMatchObject({ history_days: 30 });
    await expect(call_daemon(socket_path, "/api/call/list_library", 5 as never)).rejects.toThrow("send the arguments as a JSON list or object");
    await expect(call_daemon(socket_path, "/api/call/set_setting", { key: 5 } as never)).rejects.toThrow();
  });

  it("answers this computer's own tables: sync, backups, letting devices connect and its settings", async () => {
    await start();

    expect(await call_daemon(socket_path, "/api/device/get_sync_status", [])).toMatchObject({ state: "off", peers: [] });
    expect(await call_daemon(socket_path, "/api/backups/list_backups", [])).toEqual(expect.any(Array));
    expect(await call_daemon(socket_path, "/api/peer_listening/get_peer_listening", [])).toMatchObject({ on: true });
    await call_daemon(socket_path, "/api/daemon/set_desktop_setting", ["start_at_login", false]);
    expect(await call_daemon(socket_path, "/api/daemon/get_desktop_settings", [])).toMatchObject({ keep_running_in_background: true, start_at_login: false });
  });

  it("serves the covers kept beside its database by name", async () => {
    await start();
    const name = await put_file(folder_file_store(join(folder, "covers")), new Uint8Array([7, 8, 9]));

    expect(await get_over_socket(`/api/files/${name}`)).toEqual({ status: 200, bytes: [7, 8, 9] });
    expect((await get_over_socket("/api/files/missing")).status).toBe(404);
  });

  it("takes and restores a backup, telling the windows of the change", async () => {
    await start();
    const seen: string[] = [];
    const stop = follow_daemon_events(socket_path, "/api/events", (event) => seen.push(event));
    await until(() => seen.includes("hello"));

    // The schedule lives in the database, so a restore brings back the backup's own.
    await call_daemon(socket_path, "/api/backups/set_backup_schedule", [{ automatic: false, to_keep: 3 }]);
    const taken = (await call_daemon(socket_path, "/api/backups/create_backup", [])) as { name: string };
    await call_daemon(socket_path, "/api/backups/restore_backup", [taken.name]);
    await until(() => seen.includes("changed"));
    stop();

    expect(await call_daemon(socket_path, "/api/backups/get_backup_schedule", [])).toEqual({ automatic: false, to_keep: 3 });
    expect(seen).toContain("changed");
  });

  it("leaves a second daemon on the same database out, since the first already answers", async () => {
    await start();

    expect(await start_daemon(app, { database_path: join(folder, "media.db"), socket_path, on_stopped: () => undefined, declared_file: join(folder, "declared.json"), services: daemon_services({ schedules: false }) })).toBeNull();
  });

  it("runs its schedules, stops when asked, and only once", async () => {
    const on_stopped = vi.fn();
    const daemon = await start({ on_stopped, schedules: true });

    await call_daemon(socket_path, "/api/daemon/stop_daemon", []);
    await until(() => on_stopped.mock.calls.length > 0);
    await daemon.shut_down();

    expect(on_stopped).toHaveBeenCalledTimes(1);
    expect(await is_answering(socket_path)).toBe(false);
  });

  it("stops a while after its last window closed when it is not to keep running", async () => {
    const on_stopped = vi.fn();
    await start({ on_stopped, unused_exit_ms: 100, unused_check_ms: 20 });

    await call_daemon(socket_path, "/api/daemon/set_desktop_setting", ["keep_running_in_background", false]);
    await until(() => on_stopped.mock.calls.length > 0);

    expect(on_stopped).toHaveBeenCalledTimes(1);
  });

  it("runs as a program of its own, as the window starts it", async () => {
    const program = spawn(process.execPath, ["src/daemon/main.ts"], { env: { ...process.env, X_MEDIA_TRACKER_DB: join(folder, "media.db"), X_MEDIA_TRACKER_SOCKET: socket_path }, stdio: ["ignore", "ignore", "pipe"] });
    // What the daemon wrote to stderr, so a stop that goes wrong says why.
    let errors = "";
    program.stderr.on("data", (chunk: Buffer) => (errors += chunk.toString()));
    const exited = new Promise((resolve) => program.once("exit", resolve));
    await until(() => is_answering(socket_path));

    await call_daemon(socket_path, "/api/daemon/stop_daemon", []);

    expect(await exited, errors).toBe(0);
  });
});
