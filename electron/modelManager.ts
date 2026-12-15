import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ModelCatalogItem, ModelDownloadProgress, ModelItemStatus } from "../src/lib/types";
import type { NetworkAuditLog } from "./networkAudit";

export const OFFICIAL_XALL_MODELS: readonly ModelCatalogItem[] = [
  {
    id: "xallbi-nam",
    name: "XaLLbi NaM 73B",
    family: "73B MoA · Flagship",
    quantLabel: "XaLLPack Spine + 384 Experts (24.31 GB)",
    hfRepo: "Xall-AI/XaLLbi-NaM-73B-GGUF",
    filename: "xallbi-nam-73b.gguf",
    downloadUrl: "https://huggingface.co/Xall-AI/XaLLbi-NaM-73B-GGUF/resolve/main/xallbi-nam-73b.gguf?download=true",
    sizeBytes: 24_310_545_312,
    sha256: "06447b55e344fd45a97b9d12c4aa38cc50535285f5cd1f9fd76c2addec769bdb",
    contextLabel: "1M native",
    speedLabel: "69–76 t/s (ClassLRU + UVA)",
    minVramGb: 8,
    minRamGb: 32,
    llamaCmd: "./llama-server -m xallbi-nam-73b.gguf -c 1048576 -ngl 99 --moe-cache-mib 4096 --spec-type draft-mtp",
    ollamaCmd: "npx xall-desktop",
  },
  {
    id: "xallmi-hom",
    name: "XaLLmi HoM",
    family: "9B Dense · Compact",
    quantLabel: "XaLLPack quality-4g (3.90 bpw, 0% 1–2 bit)",
    hfRepo: "Xall-AI/XaLLmi-HoM-9B-GGUF",
    filename: "xallmi-hom.gguf",
    downloadUrl: "https://huggingface.co/Xall-AI/XaLLmi-HoM-9B-GGUF/resolve/main/xallmi-hom.gguf?download=true",
    sizeBytes: 4_378_930_688,
    sha256: "06146b4b4edc44cab9f37f23ccd3019ffea02600faf6badd1408e1fc5e5e663f",
    contextLabel: "256K (64K on 6 GB)",
    speedLabel: "54–60 t/s",
    minVramGb: 6,
    minRamGb: 16,
    llamaCmd: "llama-server -m xallmi-hom.gguf -c 262144 -ngl 99 -fa on -ctk turbo3 -ctv turbo2",
    ollamaCmd: "ollama run hf.co/Xall-AI/XaLLmi-HoM-9B-GGUF",
  },
  {
    id: "xallmi-lem",
    name: "XaLLmi LeM",
    family: "9B Dense · Full",
    quantLabel: "Q4_K_M (5.03 bpw, 0% 1–2 bit)",
    hfRepo: "Xall-AI/XaLLmi-LeM-9B-GGUF",
    filename: "xallmi-lem-Q4_K_M.gguf",
    downloadUrl: "https://huggingface.co/Xall-AI/XaLLmi-LeM-9B-GGUF/resolve/main/xallmi-lem-Q4_K_M.gguf?download=true",
    sizeBytes: 5_638_155_840,
    sha256: "118261125b84e1094ffa96ca3e2711bcdd1d5a1a4b5f9854a3a019cf5e903126",
    contextLabel: "512K (YaRN 2×)",
    speedLabel: "51–53 t/s (12+ GB) · 16 t/s (8 GB)",
    minVramGb: 8,
    minRamGb: 16,
    llamaCmd: "llama-server -m xallmi-lem-Q4_K_M.gguf -c 524288 --rope-scaling yarn --rope-scale 2 --yarn-orig-ctx 262144 --fit on --fit-ctx 524288 -fa on -ctk turbo3 -ctv turbo2",
    ollamaCmd: "ollama run hf.co/Xall-AI/XaLLmi-LeM-9B-GGUF:Q4_K_M",
  },
  {
    id: "xallbi-com",
    name: "XaLLbi CoM",
    family: "MoE 35B-A3B · Compact",
    quantLabel: "R40-mixed (−39.1%, 2.76 bpw)",
    hfRepo: "Xall-AI/XaLLbi-CoM-GGUF",
    filename: "xallbi-com.gguf",
    downloadUrl: "https://huggingface.co/Xall-AI/XaLLbi-CoM-GGUF/resolve/main/xallbi-com.gguf?download=true",
    sizeBytes: 19_460_093_760,
    sha256: "1634bf0f6671f0b571ac0a644dab9ad418661c6934ce18616e5dcebff4918a1c",
    contextLabel: "512K / 1M",
    speedLabel: "18–21 t/s (--cpu-moe)",
    minVramGb: 8,
    minRamGb: 24,
    llamaCmd: "llama-server -m xallbi-com.gguf -c 524288 -ngl 16 --cpu-moe --fit off -fa on -ctk q4_0 -ctv q4_0",
    ollamaCmd: "ollama run hf.co/Xall-AI/XaLLbi-CoM-GGUF",
  },
  {
    id: "xallbi-ion",
    name: "XaLLbi IoN",
    family: "MoE 35B-A3B · Full",
    quantLabel: "IQ4_XS (4.53 bpw, 0% 1–2 bit)",
    hfRepo: "Xall-AI/XaLLbi-IoN-GGUF",
    filename: "xallbi-ion-IQ4_XS.gguf",
    downloadUrl: "https://huggingface.co/Xall-AI/XaLLbi-IoN-GGUF/resolve/main/xallbi-ion-IQ4_XS.gguf?download=true",
    sizeBytes: 31_952_081_888,
    sha256: "06f85e104c4e78a45efae82e36c42917c2c3a7aa227cfbe37eef904de8852804",
    contextLabel: "1M native",
    speedLabel: "15–20 t/s (--cpu-moe)",
    minVramGb: 8,
    minRamGb: 32,
    llamaCmd: "llama-server -m xallbi-ion-IQ4_XS.gguf -c 1048576 -ngl 16 --cpu-moe --fit off -fa on -ctk q4_0 -ctv q4_0",
    ollamaCmd: "ollama run hf.co/Xall-AI/XaLLbi-IoN-GGUF:IQ4_XS",
  },
];

export function defaultModelsDir(): string {
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(localAppData, "XaLL", "models");
  }
  const xdg = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return path.join(xdg, "xall", "models");
}

export function isAllowedModelDownloadHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === "huggingface.co" ||
    h.endsWith(".huggingface.co") ||
    h.endsWith(".hf.co") ||
    h.endsWith(".xethub.hf.co") ||
    h.endsWith(".cloudfront.net") ||
    h.endsWith(".amazonaws.com") ||
    h === "127.0.0.1" ||
    h === "localhost"
  );
}

export async function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

async function fetchWithSafeRedirects(
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  maxRedirects = 6,
): Promise<Response> {
  let current = url;
  for (let i = 0; i <= maxRedirects; i++) {
    const parsed = new URL(current);
    const isLocal = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
    if (!isLocal && parsed.protocol !== "https:") {
      throw new Error(`Refusing insecure redirect protocol: ${parsed.protocol}`);
    }
    if (!isAllowedModelDownloadHost(parsed.hostname)) {
      throw new Error(`Blocked unexpected download redirect host: ${parsed.hostname}`);
    }
    const resp = await fetch(current, { headers, redirect: "manual", signal });
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get("location");
      if (!loc) throw new Error(`Redirect (${resp.status}) missing Location header`);
      current = new URL(loc, current).toString();
      continue;
    }
    return resp;
  }
  throw new Error("Too many redirects while downloading model");
}

export class ModelDownloadManager {
  private activeControllers = new Map<string, AbortController>();
  private progressState = new Map<string, ModelDownloadProgress>();
  private catalog: readonly ModelCatalogItem[];
  private audit?: NetworkAuditLog;

  constructor(opts?: { catalog?: readonly ModelCatalogItem[]; audit?: NetworkAuditLog }) {
    this.catalog = opts?.catalog ?? OFFICIAL_XALL_MODELS;
    this.audit = opts?.audit;
  }

  getCatalog(): readonly ModelCatalogItem[] {
    return this.catalog;
  }

  listStatuses(modelsDir: string): ModelItemStatus[] {
    const dir = modelsDir || defaultModelsDir();
    return this.catalog.map((item) => {
      const finalPath = path.join(dir, item.filename);
      const partPath = `${finalPath}.part`;
      let installed = false;
      let localSizeBytes = 0;
      let partialBytes = 0;
      try {
        if (fs.existsSync(finalPath) && fs.lstatSync(finalPath).isFile()) {
          installed = true;
          localSizeBytes = fs.statSync(finalPath).size;
        } else if (fs.existsSync(partPath) && fs.lstatSync(partPath).isFile()) {
          partialBytes = fs.statSync(partPath).size;
        }
      } catch {
        // ignore unreadable paths
      }
      return {
        ...item,
        installed,
        localPath: installed ? finalPath : undefined,
        localSizeBytes,
        partialBytes,
        activeProgress: this.progressState.get(item.id),
      };
    });
  }

  async startDownload(
    modelId: string,
    modelsDir: string,
    onProgress: (ev: ModelDownloadProgress) => void,
  ): Promise<ModelDownloadProgress> {
    const item = this.catalog.find((m) => m.id === modelId);
    if (!item) throw new Error(`Unknown official model '${modelId}'`);
    if (this.activeControllers.has(modelId)) {
      const cur = this.progressState.get(modelId);
      if (cur) return cur;
    }

    const dir = modelsDir || defaultModelsDir();
    fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
    const finalPath = path.join(dir, item.filename);
    const partPath = `${finalPath}.part`;

    if (fs.existsSync(finalPath) && fs.lstatSync(finalPath).isFile() && fs.statSync(finalPath).size === item.sizeBytes) {
      const doneEv: ModelDownloadProgress = {
        modelId,
        status: "done",
        downloadedBytes: item.sizeBytes,
        totalBytes: item.sizeBytes,
        speedBps: 0,
        localPath: finalPath,
      };
      this.progressState.set(modelId, doneEv);
      onProgress(doneEv);
      return doneEv;
    }

    let resumeOffset = 0;
    try {
      if (fs.existsSync(partPath) && fs.lstatSync(partPath).isFile()) {
        const st = fs.statSync(partPath);
        if (st.size > 0 && st.size < item.sizeBytes) {
          resumeOffset = st.size;
        } else if (st.size >= item.sizeBytes) {
          fs.unlinkSync(partPath);
        }
      }
    } catch {
      resumeOffset = 0;
    }

    const ctrl = new AbortController();
    this.activeControllers.set(modelId, ctrl);
    const emit = (ev: ModelDownloadProgress) => {
      this.progressState.set(modelId, ev);
      onProgress(ev);
    };

    emit({
      modelId,
      status: "downloading",
      downloadedBytes: resumeOffset,
      totalBytes: item.sizeBytes,
      speedBps: 0,
    });

    try {
      const headers: Record<string, string> = { "User-Agent": "XaLL-Desktop/0.2.0" };
      if (resumeOffset > 0) {
        headers.Range = `bytes=${resumeOffset}-`;
      }
      const resp = await fetchWithSafeRedirects(item.downloadUrl, headers, ctrl.signal);
      this.audit?.record({ url: item.downloadUrl, method: "GET", status: resp.status, model: item.id, scope: "registry" });

      if (!resp.ok && resp.status !== 206) {
        throw new Error(`Download failed (HTTP ${resp.status})`);
      }
      if (!resp.body) {
        throw new Error("Empty response body from model host");
      }

      const appending = resp.status === 206 && resumeOffset > 0;
      let downloaded = appending ? resumeOffset : 0;
      const contentLen = Number.parseInt(resp.headers.get("content-length") || "0", 10);
      const totalBytes = contentLen > 0 ? downloaded + contentLen : item.sizeBytes;

      const ws = fs.createWriteStream(partPath, { flags: appending ? "a" : "w" });
      const reader = resp.body.getReader();
      let lastEmitTs = Date.now();
      let lastEmitBytes = downloaded;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          if (!ws.write(value)) {
            await new Promise<void>((res, rej) => {
              ws.once("drain", res);
              ws.once("error", rej);
            });
          }
          downloaded += value.byteLength;
          const now = Date.now();
          if (now - lastEmitTs >= 250) {
            const dtSec = Math.max(0.05, (now - lastEmitTs) / 1000);
            const speedBps = Math.round((downloaded - lastEmitBytes) / dtSec);
            const etaSec = speedBps > 0 ? Math.max(0, Math.round((totalBytes - downloaded) / speedBps)) : undefined;
            emit({
              modelId,
              status: "downloading",
              downloadedBytes: downloaded,
              totalBytes,
              speedBps,
              etaSec,
            });
            lastEmitTs = now;
            lastEmitBytes = downloaded;
          }
        }
      } finally {
        await new Promise<void>((res) => ws.end(() => res()));
      }

      emit({
        modelId,
        status: "verifying",
        downloadedBytes: downloaded,
        totalBytes,
        speedBps: 0,
      });

      const actualHash = await sha256File(partPath);
      if (actualHash.toLowerCase() !== item.sha256.toLowerCase()) {
        fs.unlinkSync(partPath);
        throw new Error(`SHA-256 verification failed (expected ${item.sha256.slice(0, 12)}..., got ${actualHash.slice(0, 12)}...)`);
      }

      fs.renameSync(partPath, finalPath);
      const doneEv: ModelDownloadProgress = {
        modelId,
        status: "done",
        downloadedBytes: downloaded,
        totalBytes: downloaded,
        speedBps: 0,
        localPath: finalPath,
      };
      emit(doneEv);
      return doneEv;
    } catch (err) {
      if (ctrl.signal.aborted) {
        const partSize = fs.existsSync(partPath) ? fs.statSync(partPath).size : resumeOffset;
        const cancelEv: ModelDownloadProgress = {
          modelId,
          status: "cancelled",
          downloadedBytes: partSize,
          totalBytes: item.sizeBytes,
          speedBps: 0,
        };
        emit(cancelEv);
        return cancelEv;
      }
      const message = err instanceof Error ? err.message : String(err);
      const errEv: ModelDownloadProgress = {
        modelId,
        status: "error",
        downloadedBytes: fs.existsSync(partPath) ? fs.statSync(partPath).size : 0,
        totalBytes: item.sizeBytes,
        speedBps: 0,
        error: message,
      };
      emit(errEv);
      return errEv;
    } finally {
      this.activeControllers.delete(modelId);
    }
  }

  cancelDownload(modelId: string): boolean {
    const ctrl = this.activeControllers.get(modelId);
    if (!ctrl) return false;
    ctrl.abort();
    return true;
  }

  deleteModel(modelId: string, modelsDir: string): boolean {
    this.cancelDownload(modelId);
    const item = this.catalog.find((m) => m.id === modelId);
    if (!item) return false;
    const dir = modelsDir || defaultModelsDir();
    const finalPath = path.join(dir, item.filename);
    const partPath = `${finalPath}.part`;
    let removed = false;
    for (const target of [finalPath, partPath]) {
      try {
        if (fs.existsSync(target) && fs.lstatSync(target).isFile()) {
          fs.unlinkSync(target);
          removed = true;
        }
      } catch {
        // ignore
      }
    }
    this.progressState.delete(modelId);
    return removed;
  }

  shutdown(): void {
    for (const ctrl of this.activeControllers.values()) {
      ctrl.abort();
    }
    this.activeControllers.clear();
  }
}
