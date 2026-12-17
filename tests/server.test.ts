import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance, InjectOptions } from "fastify";

import { hidden_secret } from "@x-tech-laboratories/x-app/plugins";
import { folder_file_store } from "@x-tech-laboratories/x-app/node_file_store";
import { put_file } from "@x-tech-laboratories/x-app/sync_files";

import { method_names } from "../src/shared/store.ts";

// The calls X-App's plugin_installs host table answers for an app that takes plugins.
const plugin_install_calls = ["list_added_plugins", "add_plugin_from_url", "add_plugin_file", "remove_added_plugin"];
import { start_media_server, type MediaServer } from "./media_server.ts";

let app: FastifyInstance;
// The token every request but the sign-in tests carries.
let token = "";

// Sends one MCP request as a client speaking the 2025 protocol would, and gives back its result.
async function mcp(method: string, params: unknown = {}): Promise<Record<string, unknown>> {
  const reply = await signed({
    method: "POST",
    url: "/api/mcp",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    payload: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = /^data: (.+)$/m.exec(reply.body)?.[1] ?? reply.body;
  return (JSON.parse(data) as { result: Record<string, unknown> }).result;
}

let covers: ReturnType<typeof folder_file_store>;
let running: MediaServer | null = null;

afterEach(async () => {
  await running?.stop();
  running = null;
});

async function start(web_folder?: string): Promise<FastifyInstance> {
  running = await start_media_server(web_folder ? { web_folder } : {});
  app = running.server;
  token = running.token;
  covers = folder_file_store(join(running.folder, "data", "covers"));
  return app;
}

// A request as the signed-in tests device.
function signed(options: InjectOptions) {
  return app.inject({ ...options, headers: { ...options.headers, authorization: `Bearer ${token}` } });
}

describe("server", () => {
  it("refuses API calls until signed in, but serves the page", async () => {
    await start();
    expect((await app.inject({ method: "POST", url: "/api/call/get_settings", payload: [] })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/api/mcp", payload: {} })).statusCode).toBe(401);
    expect((await signed({ method: "POST", url: "/api/call/get_settings", payload: [] })).statusCode).toBe(200);
  });

  it("serves the built page beside the API", async () => {
    const folder = mkdtempSync(join(tmpdir(), "x-media-tracker-web-"));
    writeFileSync(join(folder, "index.html"), "<title>X-Media-Tracker</title>");
    await start(folder);
    expect((await signed({ method: "GET", url: "/" })).body).toContain("X-Media-Tracker");
    expect((await signed({ method: "GET", url: "/api/missing" })).statusCode).toBe(404);
  });

  it("answers the page's calls by name with JSON arguments", async () => {
    await start();
    const write = await signed({ method: "POST", url: "/api/call/set_setting", payload: ["library.poster_size", "w185"] });
    expect(write.statusCode).toBe(204);
    const read = await signed({ method: "POST", url: "/api/call/get_settings", payload: [] });
    expect(read.json()).toMatchObject({ "library.poster_size": "w185", "library.default_status": "planned" });
  });

  it("takes a call whose argument is a large import file", async () => {
    await start();
    const big = JSON.stringify({ log: "x".repeat(3 * 1024 * 1024) });
    const reply = await signed({ method: "POST", url: "/api/call/set_setting", payload: ["import.test", big] });
    expect(reply.statusCode).toBe(204);
  });

  it("takes the arguments by name as a JSON object too", async () => {
    await start();
    const write = await signed({ method: "POST", url: "/api/call/set_setting", payload: { value: "w500", key: "library.poster_size" } });
    expect(write.statusCode).toBe(204);
    expect((await signed({ method: "POST", url: "/api/call/get_settings", payload: {} })).json()).toMatchObject({ "library.poster_size": "w500" });
  });

  it("refuses arguments it cannot place and calls it does not know", async () => {
    await start();
    const unknown_name = await signed({ method: "POST", url: "/api/call/get_settings", payload: { not: "an argument" } });
    expect(unknown_name.statusCode).toBe(400);
    expect(unknown_name.body).toBe("unknown argument not");
    expect((await signed({ method: "POST", url: "/api/call/set_setting", payload: { key: "library.poster_size" } })).statusCode).toBe(400);
    expect((await signed({ method: "POST", url: "/api/call/drop_everything", payload: [] })).statusCode).toBeGreaterThanOrEqual(400);
  });

  it("describes every call in an OpenAPI document", async () => {
    await start();
    const document = (await signed({ method: "GET", url: "/api/openapi.json" })).json() as { paths: Record<string, { post: { operationId: string; tags: string[] } }> };
    expect(document.paths["/api/call/list_library"]!.post).toMatchObject({ operationId: "list_library", tags: ["read"] });
    expect(document.paths["/api/call/set_title_status"]!.post.tags).toEqual(["change"]);
    // Every data call, the server's own cover_files calls an export carries cover images through, and the added plugins' calls.
    expect(Object.keys(document.paths)).toHaveLength(method_names.length + 2 + plugin_install_calls.length);
    expect(Object.keys(document.paths).filter((path) => path.includes("cover_files"))).toHaveLength(2);
  });

  it("serves every call through MCP's search and run tools, keeping other services' keys out of what it reads", async () => {
    await start();
    const listed = await mcp("tools/list");
    expect((listed.tools as { name: string }[]).map((tool) => tool.name).sort()).toEqual(["run_read_tool", "run_tool", "search_tools"]);
    const searched = await mcp("tools/call", { name: "search_tools", arguments: {} });
    const found = (JSON.parse((searched.content as { text: string }[])[0]!.text) as { tools: { name: string }[] }).tools.map((tool) => tool.name);
    // An admin also gets the base's backup tools.
    expect(found.sort()).toEqual([...method_names, "list_backups", "create_backup", "get_backup_schedule", "read_cover_files", "keep_cover_files", ...plugin_install_calls].sort());
    const refused = await mcp("tools/call", { name: "run_read_tool", arguments: { name: "set_title_status", arguments: {} } });
    expect(refused.isError).toBe(true);

    const saved = await mcp("tools/call", { name: "run_tool", arguments: { name: "save_collection", arguments: { collection: { name: "Comfort", group_id: null } } } });
    const collection_id = (saved.content as { text: string }[])[0]!.text;
    const library = await mcp("tools/call", { name: "run_tool", arguments: { name: "list_library", arguments: {} } });
    expect(JSON.parse((library.content as { text: string }[])[0]!.text).collections).toContainEqual(expect.objectContaining({ id: collection_id, name: "Comfort" }));

    await signed({ method: "POST", url: "/api/call/set_setting", payload: ["library.tmdb_api_key", "not-a-real-key"] });
    await signed({ method: "POST", url: "/api/call/set_setting", payload: ["plugins", { "x-media-tracker.tmdb": { settings: { api_key: "not-a-real-key" } } }] });
    await signed({ method: "POST", url: "/api/call/set_setting", payload: ["trakt.access_token", "not-a-real-token"] });
    const settings = await mcp("tools/call", { name: "run_tool", arguments: { name: "get_settings", arguments: {} } });
    const values = JSON.parse((settings.content as { text: string }[])[0]!.text) as Record<string, unknown>;
    expect(values).toHaveProperty("library.poster_size");
    expect(values["library.tmdb_api_key"]).toBe(hidden_secret);
    expect(JSON.stringify(values.plugins)).not.toContain("not-a-real-key");
    expect(values.plugins).toMatchObject({ "x-media-tracker.tmdb": { settings: { api_key: hidden_secret } } });
    expect(values["trakt.access_token"]).toBe(hidden_secret);
    expect(values).toHaveProperty("trakt.client_id");

    // Asking MCP for the keys is refused, as only the user at the page may take them; a plain export leaves them out.
    const with_keys = await mcp("tools/call", { name: "run_tool", arguments: { name: "export_settings", arguments: { include_secrets: true } } });
    expect(with_keys.isError).toBe(true);
    expect(JSON.stringify(with_keys)).not.toContain("not-a-real-key");
    const exported = await mcp("tools/call", { name: "run_tool", arguments: { name: "export_settings", arguments: {} } });
    const file = JSON.parse((exported.content as { text: string }[])[0]!.text) as { kind: string; settings: Record<string, unknown> };
    expect(file.kind).toBe("settings");
    expect(file.settings).not.toHaveProperty("library.tmdb_api_key");
    expect(JSON.stringify(file)).not.toContain("not-a-real-key");
  });

  it("answers other devices' sealed sync calls without a sign-in, and shows its pairings only to an admin", async () => {
    await start();

    const peer_call = await app.inject({ method: "POST", url: "/api/sync/peer", headers: { "content-type": "application/octet-stream" }, payload: Buffer.from("not sealed") });
    const signed_out = await app.inject({ method: "POST", url: "/api/sync/create_pairing_code", payload: [] });
    const code = await signed({ method: "POST", url: "/api/sync/create_pairing_code", payload: [] });

    expect(peer_call.statusCode).not.toBe(401);
    expect(signed_out.statusCode).toBe(401);
    expect(code.json()).toHaveProperty("code");
  });

  it("serves a kept cover by its name to a signed-in page or device, and nothing else", async () => {
    await start();
    const name = await put_file(covers, new Uint8Array([1, 2, 3]));

    const signed_out = await app.inject({ method: "GET", url: `/api/files/${name}` });
    const kept = await signed({ method: "GET", url: `/api/files/${name}` });
    const missing = await signed({ method: "GET", url: "/api/files/not-a-cover" });

    expect(signed_out.statusCode).toBe(401);
    expect(kept.statusCode).toBe(200);
    expect([...kept.rawPayload]).toEqual([1, 2, 3]);
    expect(missing.statusCode).toBe(404);
  });

  it("lets an admin list and take the server's backups, named as before, and refuses unknown backup calls", async () => {
    await start();

    expect((await app.inject({ method: "POST", url: "/api/backups/list_backups", payload: [] })).statusCode).toBe(401);
    const taken = (await signed({ method: "POST", url: "/api/backups/create_backup", payload: [] })).json() as { name: string };
    const listed = (await signed({ method: "POST", url: "/api/backups/list_backups", payload: [] })).json() as { name: string }[];
    expect(taken.name).toMatch(/^media-.*\.db$/);
    expect(listed.map((backup) => backup.name)).toContain(taken.name);
    expect((await signed({ method: "POST", url: "/api/backups/drop_everything", payload: [] })).statusCode).toBe(404);
  });
});
