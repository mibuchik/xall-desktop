import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { providerEnvVarName } from "../src/lib/externalProviders";
import type { ExternalApiProvider } from "../src/lib/types";
import { defaultDataDir } from "./store";

interface StoredSecretEntry {
  encoding: "safeStorage" | "plain";
  value: string;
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
    this.entries = this.load();
  }

  private load(): Record<string, StoredSecretEntry> {
    if (!fs.existsSync(this.filePath)) return {};
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf-8")) as Partial<SecretFileData>;
      if (parsed && typeof parsed.keys === "object" && parsed.keys) {
        return { ...parsed.keys };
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
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: "utf-8", mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // Best-effort permission lock on platforms supporting chmod
    }
  }

  setKey(providerId: string, apiKey: string): void {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      this.deleteKey(providerId);
      return;
    }
    if (this.cipher?.isStrongEncryptionAvailable()) {
      this.entries[providerId] = {
        encoding: "safeStorage",
        value: this.cipher.encrypt(trimmed),
      };
    } else {
      this.entries[providerId] = {
        encoding: "plain",
        value: trimmed,
      };
    }
    this.persist();
  }

  getKey(providerId: string): string | null {
    const entry = this.entries[providerId];
    if (!entry) return null;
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

  hasKey(providerId: string): boolean {
    return Boolean(this.getKey(providerId));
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
  buildCodeEnvOverrides(providers: readonly ExternalApiProvider[]): Record<string, string> {
    const env: Record<string, string> = {};
    for (const provider of providers) {
      if (!provider.enabled) continue;
      const key = this.getKey(provider.id);
      if (key) {
        env[providerEnvVarName(provider.id)] = key;
      }
    }
    return env;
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
  if (!fs.existsSync(configPath)) return;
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
    const envVar = providerEnvVarName(p.id);
    const settings: Record<string, unknown> = {
      baseURL: p.baseUrl,
    };
    if (p.hasKey) {
      settings.apiKey = `{env:${envVar}}`;
    }

    const modelsMap: Record<string, unknown> = {};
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
  fs.writeFileSync(tmp, `${JSON.stringify(parsed, null, 2)}\n`, { encoding: "utf-8", mode: 0o600 });
  fs.renameSync(tmp, configPath);
}
