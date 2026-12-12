import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { XaLLApiClient } from "../electron/apiClient";
import { normalizeEndpoint, normalizeProviderEndpoint } from "../electron/endpoints";
import { ProviderSecretsStore } from "../electron/providerSecrets";
import { DesktopStore, defaultSettings } from "../electron/store";
import type { ExternalApiProvider } from "../src/lib/types";

let fixture: string;
beforeEach(() => { fixture = fs.mkdtempSync(path.resolve(".provider-security-test-")); });
afterEach(() => { vi.unstubAllGlobals(); fs.rmSync(fixture, { recursive: true, force: true }); });

const approved = { id: "ext_example", protocol: "anthropic", baseUrl: "https://api.example.test" } as const;

it("requires HTTPS outside explicit loopback and rejects URL credentials", () => {
  for (const host of ["localhost", "127.0.0.1", "[::1]"]) expect(normalizeEndpoint(`http://${host}:4321/`)).toBe(`http://${host}:4321`);
  for (const url of ["http://example.test", "http://127.0.0.2", "http://127.1", "http://2130706433", "file:///example", "https://a@b.test", "https://b.test/#", "https://b.test/?", "https://b.test\\path"]) {
    expect(() => normalizeEndpoint(url)).toThrow();
  }
  expect(normalizeProviderEndpoint("api.example.test/v1/messages", "anthropic")).toBe(approved.baseUrl);
});

it("does not dispatch a saved key to a different origin or protocol", async () => {
  const file = path.join(fixture, "keys.json");
  const keys = new ProviderSecretsStore(file, null);
  keys.setKey(approved.id, "saved-key", approved);
  const client = new XaLLApiClient(new ProviderSecretsStore(file, null));
  const request = vi.fn(async () => Response.json({ data: [] }));
  vi.stubGlobal("fetch", request);
  expect((await client.testExternalProvider({ ...approved, baseUrl: "https://other.example.test" }, approved)).ok).toBe(false);
  expect((await client.testExternalProvider({ ...approved, protocol: "openai-compatible" }, approved)).ok).toBe(false);
  expect(request).not.toHaveBeenCalled();
  expect((await client.testExternalProvider({ ...approved, baseUrl: "https://other.example.test", apiKey: "fresh-key" }, approved)).ok).toBe(true);
  expect(request).toHaveBeenCalledWith("https://other.example.test/v1/models", expect.objectContaining({ headers: expect.objectContaining({ "x-api-key": "fresh-key" }), redirect: "error" }));
});

it("requires explicit binding for a legacy key and only exports the selected bound Code key", () => {
  const keys = new ProviderSecretsStore(path.join(fixture, "keys.json"), null);
  keys.setKey(approved.id, "saved-key");
  expect(keys.getKey(approved.id, approved)).toBeNull();
  expect(keys.needsBinding(approved.id)).toBe(true);
  keys.bindKey(approved.id, approved);
  const other = { ...approved, id: "ext_other", baseUrl: "https://other.example.test" };
  keys.setKey(other.id, "other-key", other);
  const providers: ExternalApiProvider[] = [approved, other].map((record) => ({ ...record, name: record.id, models: ["test"], enabled: true, hasKey: true, createdAt: 0, updatedAt: 0 }));
  expect(keys.buildCodeEnvOverrides(providers, "ext_example/test")).toEqual({ XALL_EXT_KEY_EXAMPLE: "saved-key" });
  expect(keys.buildCodeEnvOverrides(providers, "xall-turbo/xallmi-lem:latest")).toEqual({});
});

it("sets redirect:error for the gateway and all provider test protocols", async () => {
  const pathToKey = path.join(fixture, "gateway-key");
  fs.writeFileSync(pathToKey, "fixture-gateway-key");
  const request = vi.fn(async () => Response.json({ data: [] }));
  vi.stubGlobal("fetch", request);
  const client = new XaLLApiClient();
  await client.checkHealth({ ...defaultSettings(), keyPath: pathToKey });
  expect(request).toHaveBeenCalledWith("http://127.0.0.1:8787/v1/status", expect.objectContaining({ redirect: "error" }));
  for (const protocol of ["openai-compatible", "anthropic", "gemini"] as const) {
    request.mockClear();
    await client.testExternalProvider({ baseUrl: approved.baseUrl, protocol, apiKey: "test" });
    expect(request).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ redirect: "error" }));
  }
});

it("redacts a reflected credential from API errors", async () => {
  const client = new XaLLApiClient();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("Server returned sample-key", { status: 401 })));
  const result = await client.testExternalProvider({ ...approved, id: undefined, apiKey: "sample-key" });
  expect(result.ok).toBe(false);
  expect(result.error).toContain("[redacted]");
  expect(result.error).not.toContain("sample-key");
});

it("requires main-owned approval for a non-default gateway origin and key file", () => {
  const storePath = path.join(fixture, "gateway-state.json");
  const { apiUrl, keyPath } = defaultSettings();
  const store = new DesktopStore(storePath);
  expect(store.hasGatewayApproval(apiUrl, keyPath)).toBe(true);
  const custom = { apiUrl: "https://gateway.example.test", keyPath: path.join(fixture, "key.txt") };
  store.updateSettings(custom);
  expect(store.getGatewaySettings().keyPath).toBe("");
  store.saveGatewayApproval(custom.apiUrl, custom.keyPath);
  store.updateSettings(custom);
  expect(new DesktopStore(storePath).getGatewaySettings().keyPath).toBe(custom.keyPath);
  store.updateSettings({ apiUrl: "https://other.example.test" });
  expect(store.getGatewaySettings().keyPath).toBe("");
});

it("does not export a stored key under an environment name shared by multiple providers", () => {
  const keys = new ProviderSecretsStore(path.join(fixture, "collision-keys.json"), null);
  keys.setKey(approved.id, "saved-key", approved);
  const record: ExternalApiProvider = { ...approved, name: "Example", models: ["test"], enabled: true,
    hasKey: true, createdAt: 0, updatedAt: 0 };
  const colliding = { ...record, id: "ext_example_", baseUrl: "https://other.example.test" };
  expect(() => keys.buildCodeEnvOverrides([record, colliding], "ext_example/test")).toThrow(/environment/);
});
