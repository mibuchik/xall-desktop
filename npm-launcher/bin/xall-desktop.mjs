#!/usr/bin/env node
/**
 * XaLL Desktop npm launcher (Linux x64 & Windows x64).
 * Downloads the exact matching GitHub Release artifact, verifies SHA-256 against SHA256SUMS.txt,
 * caches it locally, and launches XaLL Desktop.
 */

import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "mibuchik/xall-desktop";
const PKG_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json");
const VERSION = JSON.parse(fs.readFileSync(PKG_PATH, "utf-8")).version;
const TAG = `v${VERSION}`;
const BASE_URL = `https://github.com/${REPO}/releases/download/${TAG}`;

function cacheRoot() {
  if (process.platform === "win32") {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(base, "xall-desktop", TAG);
  }
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  return path.join(base, "xall-desktop", TAG);
}

async function fetchBuffer(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status} ${res.statusText}): ${url}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

function parseChecksum(sumsText, filename) {
  for (const line of sumsText.split(/\r?\n/)) {
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line.trim());
    if (match && match[2].trim() === filename) {
      return match[1].toLowerCase();
    }
  }
  throw new Error(`Checksum for ${filename} not found in SHA256SUMS.txt`);
}

function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

async function downloadVerified(filename, destFile) {
  console.error(`[xall-desktop] Fetching SHA256SUMS.txt (${TAG})...`);
  const sumsText = (await fetchBuffer(`${BASE_URL}/SHA256SUMS.txt`)).toString("utf-8");
  const expected = parseChecksum(sumsText, filename);

  console.error(`[xall-desktop] Downloading ${filename}...`);
  const data = await fetchBuffer(`${BASE_URL}/${filename}`);
  const actual = sha256Hex(data);
  if (actual !== expected) {
    throw new Error(`SHA-256 mismatch for ${filename}! expected=${expected} actual=${actual}`);
  }

  fs.mkdirSync(path.dirname(destFile), { recursive: true });
  const tmp = `${destFile}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, destFile);
  console.error(`[xall-desktop] Verified SHA-256 (${actual.slice(0, 12)}...).`);
  return destFile;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(`XaLL Desktop launcher ${TAG} (${REPO})

Usage:
  xall-desktop [electron-args...]    Download (once), verify SHA-256, and launch XaLL Desktop
  xall-desktop --quick               Launch compact Quick Entry bar
  xall-desktop --install-setup       (Windows) Download and run the NSIS Setup.exe installer
  xall-desktop --version             Print version`);
    return;
  }
  if (args.includes("--version") || args.includes("-v")) {
    console.log(VERSION);
    return;
  }

  const platform = process.platform;
  const arch = process.arch;
  if (arch !== "x64" || (platform !== "linux" && platform !== "win32")) {
    throw new Error(
      `Unsupported platform ${platform}/${arch}. Prebuilt binaries target linux-x64 and win32-x64. ` +
        `Build from source: https://github.com/${REPO}`,
    );
  }

  const dir = cacheRoot();
  if (platform === "linux") {
    const asset = `XaLL-Desktop-${VERSION}-linux-x86_64.AppImage`;
    const binPath = path.join(dir, asset);
    if (!fs.existsSync(binPath)) {
      await downloadVerified(asset, binPath);
      fs.chmodSync(binPath, 0o755);
    }
    const extra = process.env.WAYLAND_DISPLAY
      ? ["--ozone-platform=wayland", "--enable-features=UseOzonePlatform,WaylandWindowDecorations"]
      : [];
    const child = spawn(binPath, [...extra, ...args], { stdio: "inherit", detached: false });
    child.on("exit", (code) => process.exit(code ?? 0));
    return;
  }

  // Windows x64
  if (args.includes("--install-setup")) {
    const setupAsset = `XaLL-Desktop-Setup-${VERSION}-win-x64.exe`;
    const setupPath = path.join(dir, setupAsset);
    if (!fs.existsSync(setupPath)) {
      await downloadVerified(setupAsset, setupPath);
    }
    const child = spawn(setupPath, [], { stdio: "inherit", detached: true });
    child.unref();
    return;
  }

  const extractDir = path.join(dir, "app");
  const exePath = path.join(extractDir, "XaLL Desktop.exe");
  if (!fs.existsSync(exePath)) {
    const zipAsset = `XaLL-Desktop-${VERSION}-win-x64.zip`;
    const zipPath = path.join(dir, zipAsset);
    await downloadVerified(zipAsset, zipPath);
    fs.mkdirSync(extractDir, { recursive: true });
    console.error("[xall-desktop] Extracting Windows portable bundle...");
    const ps = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
      ],
      { stdio: "inherit" },
    );
    if (ps.status !== 0) {
      throw new Error(`Failed to extract ${zipAsset} (exit ${ps.status})`);
    }
    fs.rmSync(zipPath, { force: true });
  }
  const child = spawn(exePath, args, { stdio: "inherit", detached: false });
  child.on("exit", (code) => process.exit(code ?? 0));
}

main().catch((err) => {
  console.error(`[xall-desktop] ERROR: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
