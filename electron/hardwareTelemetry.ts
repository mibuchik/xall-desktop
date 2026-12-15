import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { GpuTelemetry, HardwareFitBadge, HardwareSnapshot } from "../src/lib/types";

function nvidiaSmiCandidates(): string[] {
  if (process.platform === "win32") {
    const sysRoot = process.env.SystemRoot || process.env.SYSTEMROOT || "C:\\Windows";
    const progFiles = process.env.ProgramFiles || "C:\\Program Files";
    return [
      path.join(sysRoot, "System32", "nvidia-smi.exe"),
      path.join(progFiles, "NVIDIA Corporation", "NVSMI", "nvidia-smi.exe"),
      "nvidia-smi.exe",
    ];
  }
  return ["nvidia-smi"];
}

function runExecFile(bin: string, args: string[], timeoutMs = 2500): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      execFile(bin, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 256 * 1024 }, (err, stdout) => {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        resolve(stdout);
      });
    } catch {
      resolve(null);
    }
  });
}

export function parseNvidiaSmiCsv(stdout: string): GpuTelemetry[] {
  const gpus: GpuTelemetry[] = [];
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(",").map((p) => p.trim());
    if (parts.length < 4) continue;
    const name = parts[0] || `NVIDIA GPU ${i}`;
    const totalMb = Number.parseFloat(parts[1]);
    const usedMb = Number.parseFloat(parts[2]);
    const freeMb = Number.parseFloat(parts[3]);
    const utilPct = parts[4] !== undefined ? Number.parseFloat(parts[4]) : Number.NaN;
    const tempC = parts[5] !== undefined ? Number.parseFloat(parts[5]) : Number.NaN;
    if (!Number.isFinite(totalMb) || totalMb <= 0) continue;
    gpus.push({
      id: i,
      vendor: "nvidia",
      name,
      totalMb: Math.round(totalMb),
      usedMb: Number.isFinite(usedMb) ? Math.round(usedMb) : 0,
      freeMb: Number.isFinite(freeMb) ? Math.round(freeMb) : Math.max(0, Math.round(totalMb - (usedMb || 0))),
      utilPct: Number.isFinite(utilPct) ? Math.round(utilPct) : undefined,
      tempC: Number.isFinite(tempC) ? Math.round(tempC) : undefined,
    });
  }
  return gpus;
}

async function detectNvidiaGpus(): Promise<GpuTelemetry[]> {
  const args = [
    "--query-gpu=name,memory.total,memory.used,memory.free,utilization.gpu,temperature.gpu",
    "--format=csv,noheader,nounits",
  ];
  for (const bin of nvidiaSmiCandidates()) {
    const out = await runExecFile(bin, args, 2500);
    if (out) {
      const parsed = parseNvidiaSmiCsv(out);
      if (parsed.length > 0) return parsed;
    }
  }
  return [];
}

function detectLinuxAmdGpus(): GpuTelemetry[] {
  if (process.platform !== "linux") return [];
  const drmDir = "/sys/class/drm";
  if (!fs.existsSync(drmDir)) return [];
  const gpus: GpuTelemetry[] = [];
  let entries: string[];
  try {
    entries = fs.readdirSync(drmDir).filter((e) => /^card\d+$/.test(e));
  } catch {
    return [];
  }
  for (const card of entries) {
    const devDir = path.join(drmDir, card, "device");
    const totalPath = path.join(devDir, "mem_info_vram_total");
    const usedPath = path.join(devDir, "mem_info_vram_used");
    if (!fs.existsSync(totalPath)) continue;
    try {
      const totalBytes = Number.parseInt(fs.readFileSync(totalPath, "utf-8").trim(), 10);
      const usedBytes = fs.existsSync(usedPath)
        ? Number.parseInt(fs.readFileSync(usedPath, "utf-8").trim(), 10)
        : 0;
      if (!Number.isFinite(totalBytes) || totalBytes <= 0) continue;
      const totalMb = Math.round(totalBytes / (1024 * 1024));
      const usedMb = Number.isFinite(usedBytes) ? Math.round(usedBytes / (1024 * 1024)) : 0;
      gpus.push({
        id: gpus.length,
        vendor: "amd",
        name: `AMD GPU (${card})`,
        totalMb,
        usedMb,
        freeMb: Math.max(0, totalMb - usedMb),
      });
    } catch {
      // ignore unreadable sysfs card
    }
  }
  return gpus;
}

export function recommendModelFits(
  vramGb: number,
  ramGb: number,
): Record<string, { badge: HardwareFitBadge; noteRu: string; noteEn: string }> {
  const hom: { badge: HardwareFitBadge; noteRu: string; noteEn: string } =
    vramGb >= 7.5
      ? { badge: "ideal", noteRu: "100% GPU · 256K @ 54–60 t/s", noteEn: "100% GPU · 256K @ 54–60 t/s" }
      : vramGb >= 5.5
        ? { badge: "ideal", noteRu: "100% GPU · 64K @ 57.8 t/s", noteEn: "100% GPU · 64K @ 57.8 t/s" }
        : { badge: "hybrid", noteRu: "CPU/гибрид (мало VRAM)", noteEn: "CPU/hybrid offload" };

  const lem: { badge: HardwareFitBadge; noteRu: string; noteEn: string } =
    vramGb >= 11.5
      ? { badge: "ideal", noteRu: "100% GPU · 512K @ 51–53 t/s", noteEn: "100% GPU · 512K @ 51–53 t/s" }
      : vramGb >= 7.5
        ? { badge: "hybrid", noteRu: "512K гибрид (--fit on · 16 t/s)", noteEn: "512K hybrid (--fit on · 16 t/s)" }
        : { badge: "tight", noteRu: "Рекомендуется от 8 ГБ VRAM", noteEn: "8+ GB VRAM recommended" };

  const com: { badge: HardwareFitBadge; noteRu: string; noteEn: string } =
    ramGb < 22
      ? { badge: "insufficient", noteRu: "Нужно от 24 ГБ RAM (19.5 ГБ)", noteEn: "Needs 24+ GB RAM (19.5 GB)" }
      : vramGb >= 5.5
        ? { badge: "cpu-moe", noteRu: "512K–1M через --cpu-moe (~20 t/s)", noteEn: "512K–1M via --cpu-moe (~20 t/s)" }
        : { badge: "tight", noteRu: "CPU-only MoE (медленнее)", noteEn: "CPU-only MoE (slower)" };

  const ion: { badge: HardwareFitBadge; noteRu: string; noteEn: string } =
    ramGb < 30
      ? { badge: "insufficient", noteRu: "Нужно от 32–48 ГБ RAM (32 ГБ)", noteEn: "Needs 32–48+ GB RAM (32 GB)" }
      : vramGb >= 7.5
        ? { badge: "cpu-moe", noteRu: "1M нативно через --cpu-moe (15–20 t/s)", noteEn: "1M native via --cpu-moe (15–20 t/s)" }
        : { badge: "tight", noteRu: "Нужно 8+ ГБ VRAM для KV 1M", noteEn: "8+ GB VRAM needed for 1M KV" };

  const nam: { badge: HardwareFitBadge; noteRu: string; noteEn: string } =
    ramGb < 28
      ? { badge: "insufficient", noteRu: "Нужно от 32 ГБ RAM (24.3 ГБ MoA)", noteEn: "Needs 32+ GB RAM (24.3 GB MoA)" }
      : vramGb >= 7.5
        ? { badge: "ideal", noteRu: "1M нативно через ClassLRU + UVA (69–76 t/s)", noteEn: "1M native via ClassLRU + UVA (69–76 t/s)" }
        : { badge: "tight", noteRu: "Нужно 8+ ГБ VRAM для MoE кэша и 1M KV", noteEn: "8+ GB VRAM needed for MoE cache & 1M KV" };

  return {
    "xallbi-nam": nam,
    "xallmi-hom": hom,
    "xallmi-lem": lem,
    "xallbi-com": com,
    "xallbi-ion": ion,
  };
}

export async function detectHardwareSnapshot(): Promise<HardwareSnapshot> {
  let gpus = await detectNvidiaGpus();
  if (gpus.length === 0) {
    gpus = detectLinuxAmdGpus();
  }
  const ramTotalGb = Number((os.totalmem() / 1024 ** 3).toFixed(1));
  const ramFreeGb = Number((os.freemem() / 1024 ** 3).toFixed(1));
  const ramUsedGb = Number(Math.max(0, ramTotalGb - ramFreeGb).toFixed(1));
  const primaryVramGb = gpus.length > 0 ? Number((gpus[0].totalMb / 1024).toFixed(1)) : 0;

  return {
    gpus,
    ramTotalGb,
    ramUsedGb,
    ramFreeGb,
    cpuCores: os.cpus().length,
    platform: process.platform,
    arch: process.arch,
    recommendations: recommendModelFits(primaryVramGb, ramTotalGb),
    sampledAt: Date.now(),
  };
}
