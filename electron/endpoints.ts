import { normalizeBaseUrl } from "../src/lib/externalProviders";
import type { ExternalApiProtocol } from "../src/lib/types";

export function normalizeEndpoint(raw: string): string {
  if (typeof raw !== "string" || /[\s\\?#\u0000-\u001f\u007f]/.test(raw.trim())) throw new Error("Invalid API base URL");
  const value = raw.trim();
  const match = /^(https?):\/\/([^/]+)(?:\/|$)/i.exec(value);
  if (!match || match[2].includes("@")) throw new Error("API base URL must use HTTPS or explicit HTTP loopback, without credentials");
  const url = new URL(value);
  if (url.protocol === "http:" && !/^(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]+)?$/i.test(match[2])) {
    throw new Error("HTTP API base URLs are only allowed on localhost, 127.0.0.1, or [::1]");
  }
  return url.href.replace(/\/+$/, "");
}

export function normalizeProviderEndpoint(raw: string, protocol: ExternalApiProtocol): string {
  if (protocol !== "openai-compatible" && protocol !== "anthropic" && protocol !== "gemini") {
    throw new Error("Unsupported API provider protocol");
  }
  const trimmed = raw.trim();
  if (/^[a-z][\w+.-]*:\/\//i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) throw new Error("Invalid API base URL protocol");
  const full = trimmed && !/^https?:\/\//i.test(trimmed) ? `https://${trimmed}` : trimmed;
  return normalizeEndpoint(normalizeBaseUrl(full ? normalizeEndpoint(full) : "", protocol));
}

export interface ProviderEndpoint {
  protocol: ExternalApiProtocol;
  baseUrl: string;
}

export function providerOrigin(endpoint: ProviderEndpoint): string {
  return new URL(normalizeProviderEndpoint(endpoint.baseUrl, endpoint.protocol)).origin;
}

export function sameProviderOrigin(first: ProviderEndpoint, second: ProviderEndpoint): boolean {
  return first.protocol === second.protocol && providerOrigin(first) === providerOrigin(second);
}
