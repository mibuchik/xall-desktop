import crypto from "node:crypto";
import type { NetworkAuditEntry, NetworkAuditScope, NetworkAuditSnapshot } from "../src/lib/types";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function classifyAuditScope(rawUrl: string, overrideScope?: NetworkAuditScope): NetworkAuditScope {
  if (overrideScope) return overrideScope;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    if (LOCAL_HOSTS.has(host)) return "local";
    if (
      host === "huggingface.co" ||
      host.endsWith(".huggingface.co") ||
      host.endsWith(".hf.co") ||
      host === "github.com" ||
      host === "raw.githubusercontent.com" ||
      host === "api.github.com"
    ) {
      return "registry";
    }
    return "cloud";
  } catch {
    return "local";
  }
}

export class NetworkAuditLog {
  private entries: NetworkAuditEntry[] = [];
  private localRequests = 0;
  private cloudRequests = 0;
  private cloudBytesOut = 0;
  private registryRequests = 0;
  private readonly maxEntries: number;

  constructor(maxEntries = 100) {
    this.maxEntries = maxEntries;
  }

  record(params: {
    url: string;
    method: string;
    status?: number;
    bytesOut?: number;
    model?: string;
    scope?: NetworkAuditScope;
  }): NetworkAuditEntry {
    const scope = classifyAuditScope(params.url, params.scope);
    let host = "unknown";
    let pathname = "/";
    try {
      const u = new URL(params.url);
      host = u.host;
      pathname = u.pathname;
    } catch {
      host = params.url.slice(0, 64);
    }

    const bytesOut = Math.max(0, Math.round(params.bytesOut || 0));
    if (scope === "local") this.localRequests += 1;
    else if (scope === "cloud") {
      this.cloudRequests += 1;
      this.cloudBytesOut += bytesOut;
    } else {
      this.registryRequests += 1;
    }

    const entry: NetworkAuditEntry = {
      id: `net_${crypto.randomBytes(4).toString("hex")}`,
      ts: Date.now(),
      host,
      path: pathname,
      method: params.method.toUpperCase(),
      scope,
      status: params.status,
      bytesOut,
      model: params.model,
    };

    this.entries.unshift(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.length = this.maxEntries;
    }
    return entry;
  }

  clear(): void {
    this.entries = [];
    this.localRequests = 0;
    this.cloudRequests = 0;
    this.cloudBytesOut = 0;
    this.registryRequests = 0;
  }

  snapshot(): NetworkAuditSnapshot {
    return {
      localRequests: this.localRequests,
      cloudRequests: this.cloudRequests,
      cloudBytesOut: this.cloudBytesOut,
      registryRequests: this.registryRequests,
      recent: [...this.entries],
    };
  }
}
