<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/xall-logo-lockup-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/xall-logo-lockup-light.svg">
    <img src="assets/brand/xall-logo-lockup-dark.svg" alt="XaLL AI" width="380">
  </picture>
</p>

# XaLL Desktop

Cross-platform Linux (Wayland / X11) and Windows desktop client for streaming chat, artifact previews, project context, and coding with the local `xall` CLI.

## Quick install (Linux & Windows)

Prebuilt binaries (`AppImage`, `.deb`, Windows NSIS `Setup.exe`, portable `.zip`) with verified `SHA256SUMS.txt` are published on [GitHub Releases](https://github.com/mibuchik/xall-desktop/releases).

### Via npm (Linux x64 & Windows x64)

```bash
npx xall-desktop
# or install globally:
npm install -g xall-desktop
xall-desktop
```

### One-line installers

```bash
# Linux x86_64 (installs SHA-256-verified AppImage + .desktop launcher)
curl -fsSL https://github.com/mibuchik/xall-desktop/releases/latest/download/install-linux.sh | bash
```

```powershell
# Windows x64 PowerShell (downloads & runs SHA-256-verified Setup.exe)
irm https://github.com/mibuchik/xall-desktop/releases/latest/download/install-windows.ps1 | iex
```

> **Windows SmartScreen note:** Release installers are currently unsigned open-source builds. If SmartScreen prompts, click **More info → Run anyway** (or verify against `SHA256SUMS.txt`).

## Models and providers

The app supports four XaLL model profiles through the local `xall-api` gateway. Find the model cards and weights on [Xall-AI on Hugging Face](https://huggingface.co/Xall-AI).

| Model | Gateway ID |
| --- | --- |
| XaLLmi LeM | `xallmi-lem` |
| XaLLmi HoM | `xallmi-hom` |
| XaLLbi IoN | `xallbi-ion` |
| XaLLbi CoM | `xallbi-com` |

In **Settings → API**, you can also configure OpenAI, Anthropic, Gemini, or a custom OpenAI-compatible endpoint for Chat and Code. Code requires the local `xall` CLI. Which models you can run depends on the gateway or provider you've set up.

## Features

- **Chat, Real `/compact` & Live Context Meter:** Streams reasoning and Markdown responses with per-message telemetry (`tok/s`, `TTFT`, token count, `Local/Cloud` indicator), **Fork from here** conversation branching, live context-window usage meter (`/status`), and real history compaction (`/compact`) that summarizes older turns to reclaim context tokens.
- **Local Arena (Compare 2 Models):** Send one prompt across two models side-by-side (auto-sequential on single GPU, parallel with cloud providers), inspect live `tok/s` & `TTFT`, and promote the winner into a full chat thread.
- **Models & Hardware Telemetry:** Live cross-platform GPU/VRAM & RAM monitor (`nvidia-smi` + Linux AMD sysfs), automatic hardware fit recommendations, zero-telemetry **Privacy Network Audit** log, and 1-click official `Xall-AI` Hugging Face GGUF downloads with resume & SHA-256 verification.
- **Projects & Local RAG (BM25 + PDF):** Attach individual files or index entire local folders (`.md`, `.txt`, code, `.pdf` via pure-JS `unpdf` — zero Docker, zero native addons) with clickable `[file:Lstart-Lend]` / `[file · p.N]` citations.
- **Artifacts:** Captures HTML, SVG, Mermaid, Markdown, and code. You can switch versions, view the source, copy it, or save it to a file. Mermaid previews render offline.
- **Code Workspace (AGENTS.md, Permissions, Checkpoints, Diff Review & Automations):**
  - **Project Memory (`AGENTS.md` + `/init`):** Auto-discovers repo `AGENTS.md` and global `~/.config/xall/AGENTS.md`, provides a built-in editor modal, and scans repo manifests via `/init` to generate project instructions.
  - **Execution Permission Modes (`/permissions`):** Switch between `Read-Only` (enforced via `--agent plan` + blocked shell), `Workspace-Write`, and `Full-Auto` (auto-worktree in Git repos; explicit approval & sensitive dotfile guard when targeting `~`).
  - **Checkpoints & 1-Click `/undo`:** Captures pre-run Git or bounded folder checkpoints before mutating Code runs and offers 1-click rollback on every run card.
  - **Inline Diff Review & Base-Branch Diff:** Toggle between uncommitted changes and `git diff <base>...HEAD`, attach inline comments to specific diff lines, and batch-dispatch them to the agent to fix.
  - **Local Automations (`/automations`):** Schedule recurring local agent or shell checks with native approval dialogs, manual **Run Now**, and run history logs.
- **Quick Entry:** Launch `xall-desktop --quick` for a floating prompt bar that hands off to a new chat. On Niri, add this binding to `~/.config/niri/config.kdl`:

  ```kdl
  binds {
      Alt+Space { spawn "xall-desktop" "--quick"; }
  }
  ```

## Setup and build

Install Bun. For local XaLL chat, start `xall-api`; the default gateway is `http://127.0.0.1:8787` and the default key file is `~/.config/xall-api/personal.key`. For Code, install the `xall` CLI. You can set `XALL_BIN` if it is not installed at `~/.local/bin/xall`.

```bash
bun install --frozen-lockfile
bun run typecheck
bun run test
bun run build
```

Run `bun run start`, or use `bash scripts/install-desktop.sh` to install the application launcher and run `xall-desktop`.

## Security model

- The main and Quick Entry windows use context isolation and Electron's renderer sandbox. Node integration and webviews are off. Privileged IPC requires the main window's top frame and exact app URL. Quick Entry can submit a prompt, close itself, and read its appearance and prompt defaults; it cannot read chat history, edit settings, or run commands. Browser permission requests are denied. The packaged windows cannot navigate to other files, and external HTTP(S) links from the main window open in the system browser.
- Workspace actions use the active folder selected through the native picker or previously approved by the app. Reads require regular files whose real paths stay inside that folder. Restores and skill installation reject symlink paths. The app's Git commands disable repository hooks, fsmonitor, external diff and text conversion helpers, and configured clean and smudge filters. Git views fall back to snapshots when the selected folder does not contain its own supported Git metadata directory. The native project-file and artifact-save dialogs can open or save files outside the active workspace.
- Shell commands need native confirmation each time. The Code agent needs approval for each workspace per main-window session. MCP servers do not start automatically; saving or reloading a server requires approval before launch. Approved commands, MCP servers, and the Code CLI run with your local user permissions. The workspace and Electron renderer checks do not sandbox those processes.
- Main-process API requests require HTTPS except for explicit `localhost`, `127.0.0.1`, and `[::1]` HTTP endpoints. They do not follow redirects. Stored external keys are bound to a provider, protocol, and origin. The first use of an older unbound key asks for approval. Changing origin or protocol requires a new key or clearing the saved key. A non-default gateway key file and destination must also be approved. Code receives only the selected external provider key in its child-process environment; the separately installed CLI and its provider libraries handle their own network requests. Use Code only with workspaces and CLI configurations you trust.
- HTML, SVG, and Mermaid previews run in an opaque-origin iframe with `sandbox="allow-scripts"`. A content security policy precedes artifact markup and blocks network connections, external resources, and nested frames. Electron blocks subframe document navigation other than the app's initial registered preview URL. Use **Source** to inspect an artifact without running its scripts.
- External keys use Electron safe storage when it has an OS keyring, or a local file restricted to the user otherwise. Treat approved providers as trust boundaries: they receive the chat, project, or Code context sent to their models.

See [SECURITY.md](SECURITY.md) for private reporting instructions.

## License

The desktop application is licensed under the [GNU Affero General Public License, version 3 or later](LICENSE) (`AGPL-3.0-or-later`). The XaLL model weights are licensed separately under Apache 2.0; see the respective model cards.
