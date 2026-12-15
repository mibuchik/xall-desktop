import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseExternalCodeModelSpec, providerEnvVarName } from "../src/lib/externalProviders";
import type { ExternalApiProvider } from "../src/lib/types";
import { defaultDataDir } from "./store";
import { normalizeEndpoint, normalizeProviderEndpoint, providerOrigin, type ProviderEndpoint } from "./endpoints";

interface StoredSecretEntry {
  encoding: "safeStorage" | "plain";
  value: string;
  binding?: { origin: string; protocol: ProviderEndpoint["protocol"] };
}

interface SecretFileData {
  version: 1;
  keys: Record<string, StoredSecretEntry>;
}

export interface SecretCipher {
  isStrongEncryptionAvailable(): boolean;
  encrypt(plain: string): string;
  decrypt(encoded: string): string;
}

/**
 * Resolve Electron safeStorage only when backed by a real OS keyring.
 * On Linux desktops without libsecret/kwallet, Electron silently falls back to
 * `basic_text` (a hardcoded static key), which provides no real confidentiality;
 * in that case we store strictly in a mode-0600 local file instead.
 */
export function createElectronSecretCipher(): SecretCipher | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require("electron") as {
      safeStorage?: {
        isEncryptionAvailable?: () => boolean;
        getSelectedStorageBackend?: () => string;
        encryptString?: (plain: string) => Buffer;
        decryptString?: (buf: Buffer) => string;
      };
    };
    const ss = electron?.safeStorage;
    if (!ss || typeof ss.isEncryptionAvailable !== "function") return null;
    return {
      isStrongEncryptionAvailable(): boolean {
        try {
          if (!ss.isEncryptionAvailable?.()) return false;
          if (process.platform === "linux" && typeof ss.getSelectedStorageBackend === "function") {
            const backend = ss.getSelectedStorageBackend();
            if (!backend || backend === "basic_text") return false;
          }
          return true;
        } catch {
          return false;
        }
      },
      encrypt(plain: string): string {
        return ss.encryptString!(plain).toString("base64");
      },
      decrypt(encoded: string): string {
        return ss.decryptString!(Buffer.from(encoded, "base64"));
      },
    };
  } catch {
    return null;
  }
}

export class ProviderSecretsStore {
  readonly filePath: string;
  private cipher: SecretCipher | null;
  private entries: Record<string, StoredSecretEntry>;

  constructor(filePath?: string, cipher?: SecretCipher | null) {
    this.filePath = filePath || path.join(defaultDataDir(), "provider-secrets.json");
    this.cipher = cipher === undefined ? createElectronSecretCipher() : cipher;
    this.entries = Object.assign(Object.create(null) as Record<string, StoredSecretEntry>, this.load());
  }

  private load(): Record<string, StoredSecretEntry> {
    if (!fs.existsSync(this.filePath)) return {};
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf-8")) as Partial<SecretFileData>;
      if (parsed && typeof parsed.keys === "object" && parsed.keys) {
        return Object.assign(Object.create(null) as Record<string, StoredSecretEntry>, parsed.keys);
      }
      return {};
    } catch {
      return {};
    }
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const payload: SecretFileData = { version: 1, keys: this.entries };
    const tmp = `${this.filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: "utf-8", mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, this.filePath);
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // Best-effort permission lock on platforms supporting chmod
    }
  }

  setKey(providerId: string, apiKey: string, endpoint?: ProviderEndpoint): void {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      this.deleteKey(providerId);
      return;
    }
    const binding = endpoint ? { protocol: endpoint.protocol, origin: providerOrigin(endpoint) } : undefined;
    if (this.cipher?.isStrongEncryptionAvailable()) {
      this.entries[providerId] = {
        encoding: "safeStorage",
        value: this.cipher.encrypt(trimmed),
        binding,
      };
    } else {
      this.entries[providerId] = {
        encoding: "plain",
        value: trimmed,
        binding,
      };
    }
    this.persist();
  }

  getKey(providerId: string, endpoint: ProviderEndpoint): string | null {
    const entry = this.entries[providerId];
    if (!entry?.binding || entry.binding.protocol !== endpoint.protocol || entry.binding.origin !== providerOrigin(endpoint)) return null;
    if (typeof entry.value !== "string") return null;
    if (entry.encoding === "safeStorage") {
      if (!this.cipher) return null;
      try {
        return this.cipher.decrypt(entry.value).trim() || null;
      } catch {
        return null;
      }
    }
    return entry.value.trim() || null;
  }

  hasStoredKey(providerId: string): boolean {
    return Boolean(this.entries[providerId]);
  }

  needsBinding(providerId: string): boolean {
    return this.hasStoredKey(providerId) && !this.entries[providerId].binding;
  }

  bindKey(providerId: string, endpoint: ProviderEndpoint): void {
    if (!this.needsBinding(providerId)) throw new Error("Only unbound legacy keys can be approved this way");
    this.entries[providerId].binding = { origin: providerOrigin(endpoint), protocol: endpoint.protocol };
    this.persist();
  }

  deleteKey(providerId: string): void {
    if (!(providerId in this.entries)) return;
    delete this.entries[providerId];
    this.persist();
  }

  /**
   * Build process-scoped env vars (`XALL_EXT_KEY_<SLUG>`) for spawning `xall` CLI
   * without writing raw API keys into `~/.config/xall/xall.json`.
   */
  buildCodeEnvOverrides(providers: readonly ExternalApiProvider[], modelSpec: string): Record<string, string> {
    const selected = parseExternalCodeModelSpec(modelSpec, providers);
    if (!selected?.provider.enabled) return {};
    const { provider } = selected;
    const key = this.getKey(provider.id, provider);
    if (!key && this.hasStoredKey(provider.id)) throw new Error("Approve or replace this provider key in Settings → API");
    if (!key) return {};
    const envName = providerEnvVarName(provider.id);
    if (providers.some((other) => other.id !== provider.id && other.enabled && providerEnvVarName(other.id) === envName)) {
      throw new Error("Two providers share a Code credential environment name. Re-create one under a different name.");
    }
    return { [envName]: key };
  }
}

export function defaultXallCliConfigPath(): string {
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(xdg, "xall", "xall.json");
}

function xallPackageForProtocol(protocol: ExternalApiProvider["protocol"]): string {
  if (protocol === "anthropic") return "@xall-ai/ai/providers/anthropic-compatible";
  if (protocol === "gemini") return "@xall-ai/ai/providers/google";
  return "@xall-ai/ai/providers/openai-compatible";
}

/**
 * Synchronize Desktop's managed external providers (`ext_*`) into `~/.config/xall/xall.json`
 * so the Code tab can run any external model via `xall run -m ext_<slug>/<modelId>`.
 * Raw secrets are NEVER written to `xall.json` — only `{env:XALL_EXT_KEY_...}` references.
 */
export function syncExternalProvidersToXallConfig(
  providers: readonly ExternalApiProvider[],
  configPath: string = defaultXallCliConfigPath(),
): void {
  const stat = fs.lstatSync(configPath, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isFile() || stat.size > 2_000_000) throw new Error("Invalid XaLL CLI config file");
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(fs.readFileSync(configPath, "utf-8")) as Record<string, unknown>;
  } catch {
    return;
  }
  if (!parsed || typeof parsed !== "object") return;

  const existingProviders =
    parsed.providers && typeof parsed.providers === "object"
      ? { ...(parsed.providers as Record<string, unknown>) }
      : {};

  // Remove previously managed Desktop external entries (`ext_*`) while preserving xall-turbo/ollama/manual providers
  for (const key of Object.keys(existingProviders)) {
    if (key.startsWith("ext_")) {
      delete existingProviders[key];
    }
  }

  for (const p of providers) {
    if (!p.enabled || !p.id.startsWith("ext_") || p.models.length === 0) continue;
    let baseURL: string;
    try {
      baseURL = normalizeProviderEndpoint(p.baseUrl, p.protocol);
    } catch {
      continue;
    }
    const envVar = providerEnvVarName(p.id);
    const settings: Record<string, unknown> = {
      baseURL,
    };
    if (p.hasKey) {
      settings.apiKey = `{env:${envVar}}`;
    }

    const modelsMap: Record<string, unknown> = Object.create(null);
    for (const modelId of p.models) {
      modelsMap[modelId] = {
        modelID: modelId,
        name: `${modelId} (${p.name})`,
        limit: { context: 128000, output: 16384 },
        capabilities: { tools: true, input: ["text"], output: ["text"] },
      };
    }

    const providerBlock: Record<string, unknown> = {
      name: p.name,
      package: xallPackageForProtocol(p.protocol),
      settings,
      models: modelsMap,
    };
    if (p.hasKey) {
      providerBlock.env = [envVar];
    }
    existingProviders[p.id] = providerBlock;
  }

  parsed.providers = existingProviders;
  const tmp = `${configPath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(parsed, null, 2)}\n`, { encoding: "utf-8", mode: 0o600, flag: "wx" });
  fs.renameSync(tmp, configPath);
}

const LOCAL_MODEL_LIMITS: Record<string, { context: number; output: number }> = {
  "xallbi-nam:latest": { context: 1048576, output: 16384 },
  "xallmi-lem:latest": { context: 524288, output: 16384 },
  "xallmi-hom:latest": { context: 262144, output: 16384 },
  "xallbi-ion:latest": { context: 1048576, output: 16384 },
  "xallbi-com:latest": { context: 524288, output: 16384 },
};

/**
 * Keep the local `xall-turbo` provider in `~/.config/xall/xall.json` routed through
 * the unified `xall-api` gateway (e.g. `http://127.0.0.1:8787/v1`) instead of a single
 * backend port (`11435`), so all 4 local models (`LeM`, `HoM`, `IoN`, `CoM`) and
 * exclusive VRAM unloading work identically in Code and Chat.
 * Never writes raw secrets — only `{file:<keyPath>}` references.
 */
export function syncLocalGatewayToXallConfig(
  apiUrl: string,
  keyPath: string,
  configPath: string = defaultXallCliConfigPath(),
): boolean {
  const stat = fs.lstatSync(configPath, { throwIfNoEntry: false });
  if (!stat || !stat.isFile() || stat.size > 2_000_000) return false;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(fs.readFileSync(configPath, "utf-8")) as Record<string, unknown>;
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== "object") return false;

  let normalizedApi: string;
  try {
    normalizedApi = normalizeEndpoint(apiUrl);
  } catch {
    return false;
  }
  const desiredBaseUrl = normalizedApi.endsWith("/v1") ? normalizedApi : `${normalizedApi}/v1`;
  const cleanKeyPath = typeof keyPath === "string" ? keyPath.trim() : "";
  const desiredApiKey = cleanKeyPath ? `{file:${cleanKeyPath}}` : undefined;

  const providers =
    parsed.providers && typeof parsed.providers === "object"
      ? (parsed.providers as Record<string, unknown>)
      : null;
  if (!providers) return false;

  const turbo = providers["xall-turbo"];
  if (!turbo || typeof turbo !== "object") return false;
  const turboObj = turbo as Record<string, unknown>;
  const settings =
    turboObj.settings && typeof turboObj.settings === "object"
      ? (turboObj.settings as Record<string, unknown>)
      : {};

  let changed = false;
  if (settings.baseURL !== desiredBaseUrl) {
    settings.baseURL = desiredBaseUrl;
    changed = true;
  }
  if (desiredApiKey && settings.apiKey !== desiredApiKey) {
    settings.apiKey = desiredApiKey;
    changed = true;
  }
  turboObj.settings = settings;

  const models =
    turboObj.models && typeof turboObj.models === "object"
      ? (turboObj.models as Record<string, unknown>)
      : null;
  if (models) {
    for (const [modelId, targetLimit] of Object.entries(LOCAL_MODEL_LIMITS)) {
      const entry = models[modelId];
      if (entry && typeof entry === "object") {
        const entryObj = entry as Record<string, unknown>;
        const curLimit = entryObj.limit as { context?: number; output?: number } | undefined;
        if (!curLimit || curLimit.context !== targetLimit.context || curLimit.output !== targetLimit.output) {
          entryObj.limit = { ...targetLimit };
          changed = true;
        }
        // Remove stale per-model baseURL overrides (e.g. direct :11436) so all 4 models route through unified xall-api
        const modelSettings = entryObj.settings as Record<string, unknown> | undefined;
        if (modelSettings && typeof modelSettings === "object" && "baseURL" in modelSettings) {
          delete modelSettings.baseURL;
          if (Object.keys(modelSettings).length === 0) {
            delete entryObj.settings;
          }
          changed = true;
        }
      }
    }
  }

  if (!changed) return false;
  const tmp = `${configPath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${JSON.stringify(parsed, null, 2)}\n`, { encoding: "utf-8", mode: 0o600, flag: "wx" });
  fs.renameSync(tmp, configPath);
  return true;
}
