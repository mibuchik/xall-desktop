import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseNvidiaSmiCsv, recommendModelFits } from "../electron/hardwareTelemetry";
import { isAllowedModelDownloadHost, ModelDownloadManager } from "../electron/modelManager";
import { classifyAuditScope, NetworkAuditLog } from "../electron/networkAudit";
import { buildRagContextBlock, importProjectFolder, searchProjectKnowledge, tokenizeForRag } from "../electron/ragIndex";
import { DesktopStore } from "../electron/store";
import type { ModelCatalogItem, Project } from "../src/lib/types";

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
});

describe("hardwareTelemetry", () => {
  it("parses nvidia-smi CSV lines accurately", () => {
    const csv = "NVIDIA GeForce RTX 4060 Laptop GPU, 8188, 5120, 3068, 37, 54\n";
    const gpus = parseNvidiaSmiCsv(csv);
    expect(gpus).toHaveLength(1);
    expect(gpus[0]).toMatchObject({
      vendor: "nvidia",
      name: "NVIDIA GeForce RTX 4060 Laptop GPU",
      totalMb: 8188,
      usedMb: 5120,
      freeMb: 3068,
      utilPct: 37,
      tempC: 54,
    });
  });

  it("recommends accurate fits across 6GB/16GB and 8GB/32GB hardware tiers", () => {
    const lowTier = recommendModelFits(6, 16);
    expect(lowTier["xallmi-hom"].badge).toBe("ideal");
    expect(lowTier["xallbi-com"].badge).toBe("insufficient");
    expect(lowTier["xallbi-ion"].badge).toBe("insufficient");

    const midTier = recommendModelFits(8, 32);
    expect(midTier["xallmi-hom"].badge).toBe("ideal");
    expect(midTier["xallmi-lem"].badge).toBe("hybrid");
    expect(midTier["xallbi-com"].badge).toBe("cpu-moe");
    expect(midTier["xallbi-ion"].badge).toBe("cpu-moe");

    const highTier = recommendModelFits(16, 64);
    expect(highTier["xallmi-lem"].badge).toBe("ideal");
  });
});

describe("networkAudit", () => {
  it("classifies local, registry, and cloud requests accurately", () => {
    expect(classifyAuditScope("http://127.0.0.1:8787/v1/messages")).toBe("local");
    expect(classifyAuditScope("https://huggingface.co/Xall-AI/XaLLmi-HoM-9B-GGUF")).toBe("registry");
    expect(classifyAuditScope("https://api.openai.com/v1/chat/completions")).toBe("cloud");

    const log = new NetworkAuditLog(10);
    log.record({ url: "http://127.0.0.1:8787/v1/messages", method: "POST", status: 200, bytesOut: 1200 });
    log.record({ url: "https://api.openai.com/v1/chat/completions", method: "POST", status: 200, bytesOut: 850 });
    const snap = log.snapshot();
    expect(snap.localRequests).toBe(1);
    expect(snap.cloudRequests).toBe(1);
    expect(snap.cloudBytesOut).toBe(850);
    expect(snap.recent).toHaveLength(2);

    log.clear();
    expect(log.snapshot().cloudRequests).toBe(0);
  });
});

describe("modelManager", () => {
  it("strictly allowlists official download hosts", () => {
    expect(isAllowedModelDownloadHost("huggingface.co")).toBe(true);
    expect(isAllowedModelDownloadHost("cas-bridge.xethub.hf.co")).toBe(true);
    expect(isAllowedModelDownloadHost("evil.example.com")).toBe(false);
    expect(isAllowedModelDownloadHost("169.254.169.254")).toBe(false);
  });

  it("downloads, verifies SHA-256 atomically, and rejects corrupted payloads", async () => {
    const payload = Buffer.from("XALL-GGUF-TEST-BINARY-PAYLOAD-1234567890");
    const goodSha = crypto.createHash("sha256").update(payload).digest("hex");
    let serveCorrupt = false;

    const server = http.createServer((_req, res) => {
      const body = serveCorrupt ? Buffer.from("CORRUPTED-BYTES") : payload;
      res.writeHead(200, { "Content-Length": String(body.length) });
      res.end(body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Failed to bind mock server");
    const baseUrl = `http://127.0.0.1:${addr.port}/model.gguf`;

    const dir = makeTempDir("xall-models-");
    const catalog: ModelCatalogItem[] = [
      {
        id: "test-model",
        name: "Test Model",
        family: "9B",
        quantLabel: "Q4",
        hfRepo: "Xall-AI/Test",
        filename: "test-model.gguf",
        downloadUrl: baseUrl,
        sizeBytes: payload.length,
        sha256: goodSha,
        contextLabel: "256K",
        speedLabel: "58 t/s",
        minVramGb: 6,
        minRamGb: 16,
        llamaCmd: "llama-server -m test-model.gguf",
        ollamaCmd: "ollama run test",
      },
    ];
    const mgr = new ModelDownloadManager({ catalog });

    try {
      // 1. Corrupt hash must fail and clean up .part file
      serveCorrupt = true;
      const badRes = await mgr.startDownload("test-model", dir, () => {});
      expect(badRes.status).toBe("error");
      expect(badRes.error).toContain("SHA-256 verification failed");
      expect(fs.existsSync(path.join(dir, "test-model.gguf"))).toBe(false);

      // 2. Valid hash succeeds and installs atomically
      serveCorrupt = false;
      const okRes = await mgr.startDownload("test-model", dir, () => {});
      expect(okRes.status).toBe("done");
      expect(fs.existsSync(path.join(dir, "test-model.gguf"))).toBe(true);
      const list = mgr.listStatuses(dir);
      expect(list[0].installed).toBe(true);

      // 3. Delete removes model cleanly
      expect(mgr.deleteModel("test-model", dir)).toBe(true);
      expect(fs.existsSync(path.join(dir, "test-model.gguf"))).toBe(false);
    } finally {
      server.close();
    }
  });
});

describe("ragIndex (local BM25 + folder import)", () => {
  it("tokenizes Cyrillic, Latin, and camelCase identifiers and retrieves ranked citations", () => {
    expect(tokenizeForRag("Оптимизация queueManager и VRAM")).toEqual([
      "оптимизация",
      "queue",
      "manager",
      "vram",
    ]);

    const project: Project = {
      id: "prj_1",
      name: "XaLL Docs",
      description: "",
      systemPrompt: "",
      ragEnabled: true,
      files: [
        {
          id: "f1",
          name: "docs/architecture.md",
          content: "Line 1 intro\nDeltaNet recurrent gates require Q8_0 precision to avoid degradation.\nEnd of file.",
          size: 100,
          addedAt: 1,
        },
        {
          id: "f2",
          name: "docs/deploy.md",
          content: "Deploy static Astro build to Vercel with strict Content-Security-Policy header.",
          size: 80,
          addedAt: 1,
        },
        {
          id: "f3",
          name: "notes/ru-guide.md",
          content: "Настройка локальной очереди запросов и защита от переполнения видеопамяти на 8 ГБ GPU.",
          size: 120,
          addedAt: 1,
        },
        {
          id: "f4",
          name: "src/extra.ts",
          content: "export const unusedHelper = 42;",
          size: 32,
          addedAt: 1,
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };

    const hitsEn = searchProjectKnowledge(project.files, "DeltaNet Q8_0 precision", 3);
    expect(hitsEn.length).toBeGreaterThan(0);
    expect(hitsEn[0].fileName).toBe("docs/architecture.md");
    expect(hitsEn[0].startLine).toBe(1);

    const hitsRu = searchProjectKnowledge(project.files, "переполнения видеопамяти GPU", 3);
    expect(hitsRu.length).toBeGreaterThan(0);
    expect(hitsRu[0].fileName).toBe("notes/ru-guide.md");

    const ctx = buildRagContextBlock(project, "DeltaNet Q8_0");
    expect(ctx.citations.length).toBeGreaterThan(0);
    expect(ctx.contextBlock).toContain("docs/architecture.md");
  });

  it("imports a local folder safely while skipping node_modules and symlinks", async () => {
    const root = makeTempDir("xall-rag-folder-");
    fs.mkdirSync(path.join(root, "docs"), { recursive: true });
    fs.mkdirSync(path.join(root, "node_modules", "pkg"), { recursive: true });
    fs.writeFileSync(path.join(root, "docs", "guide.md"), "# Guide\nXaLLPack keeps 0% 2-bit weights.\n", "utf-8");
    fs.writeFileSync(path.join(root, "node_modules", "pkg", "ignored.js"), "console.log('ignore');", "utf-8");

    const outside = makeTempDir("xall-rag-outside-");
    fs.writeFileSync(path.join(outside, "secret.txt"), "top secret", "utf-8");
    fs.symlinkSync(path.join(outside, "secret.txt"), path.join(root, "leak.txt"));

    const imported = await importProjectFolder(root);
    expect(imported.files.map((f) => f.name)).toEqual(["docs/guide.md"]);
    expect(imported.skippedCount).toBeGreaterThanOrEqual(1);
  });
});

describe("DesktopStore forkThread & promoteCompareWinner", () => {
  it("forks a conversation up to a chosen message without mutating the original", () => {
    const dir = makeTempDir("xall-store-");
    const store = new DesktopStore(path.join(dir, "state.json"));
    const thr = store.createThread({ title: "Main chat", model: "xallmi-hom" });
    store.appendMessage(thr.id, { id: "m1", role: "user", content: "First Q", createdAt: 1 });
    store.appendMessage(thr.id, { id: "m2", role: "assistant", content: "First A", createdAt: 2 });
    store.appendMessage(thr.id, { id: "m3", role: "user", content: "Second Q", createdAt: 3 });

    const forked = store.forkThread(thr.id, "m2");
    expect(forked).not.toBeNull();
    expect(forked!.messages).toHaveLength(2);
    expect(forked!.forkedFromThreadId).toBe(thr.id);
    expect(forked!.forkedFromMessageId).toBe("m2");
    expect(forked!.title).toContain("(branch)");
    expect(store.getThread(thr.id)!.messages).toHaveLength(3);

    const promoted = store.promoteCompareWinner({
      prompt: "Compare prompt",
      answer: "Winner answer",
      model: "xallbi-ion",
      effort: "high",
      metrics: { tokensPerSec: 18.5, ttftMs: 420, outputTokens: 120, isLocal: true },
    });
    expect(promoted.messages).toHaveLength(2);
    expect(promoted.messages[1].metrics?.tokensPerSec).toBe(18.5);
  });
});
