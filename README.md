<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/xall-logo-lockup-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/xall-logo-lockup-light.svg">
    <img src="assets/brand/xall-logo-lockup-dark.svg" alt="XaLL AI" width="380">
  </picture>
</p>

# XaLL Desktop

Native Linux and Wayland desktop client for local XaLL models (`XaLLmi LeM` and `XaLLbi IoN`). It connects to a local `xall-api` gateway over `/v1/messages` and pairs streaming reasoning chat with live sandboxed artifacts, reusable project workspaces, a local code runner, stdio MCP servers, and a floating quick-entry bar.

## What is included

Chats stream live thinking traces (`<think>`) alongside final markdown responses, with per-thread controls for model selection (`xallmi-lem`, `xallbi-ion`, `xall-auto`), seven reasoning effort levels (`ultra_low` through `over_ultra`), MegaThink toggling, and file or image attachments. API keys stay inside the Electron main process and are never exposed to renderer code.

A split-pane artifact drawer automatically captures `<xall-artifact>` blocks as well as substantial HTML, SVG, Mermaid, Markdown, and code blocks. HTML, SVG, and offline Mermaid previews run inside a blob-backed iframe with `sandbox="allow-scripts"` and no `allow-same-origin`, enforcing a strict Content Security Policy that blocks network exfiltration. Each artifact tracks versions (`v1`, `v2`) and supports toggling between rendered preview and source, copying, or saving to disk.

Projects let you keep reusable system instructions and local text or code reference files grouped together. Assigning a thread to a project injects its instructions and knowledge files into every turn automatically.

The Code workspace opens any local directory, shows an interactive file tree alongside live `git status` and colorized `git diff`, and spawns the local `xall` CLI agent with streaming console output.

A built-in local stdio MCP host reads `~/.config/xall-desktop/mcp.json` using the standard `mcpServers` JSON format. Connected servers and local skills (`~/.agents/skills`) advertise their capabilities to the model automatically and execute multi-turn tool calls directly inside chat and code workspaces. Settings also includes an Appearance switcher with Warm Charcoal (default), Linear Graphite, Warm Paper (light), and System themes tuned for long reading sessions.

Running `xall-desktop --quick` opens a compact floating prompt bar that promotes your query straight into a new streaming conversation in the main window. On Niri, bind it in `~/.config/niri/config.kdl`:

```kdl
binds {
    Alt+Space { spawn "xall-desktop" "--quick"; }
}
```

## Setup and build

Requires Bun (or Node 22+) and a running local `xall-api` gateway on `http://127.0.0.1:8787` with a key file at `~/.config/xall-api/personal.key`.

```bash
bun install
bun run typecheck
bun run test
bun run build
bash scripts/install-desktop.sh
```

Launch the desktop app from your application launcher or terminal:

```bash
xall-desktop
```

## Security model

The Electron main process creates windows with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and `webviewTag: false`. Renderer navigation is restricted to the local bundle, external links open in the system browser only for `http:` or `https:` URLs, markdown HTML is sanitized through native `Element.prototype.setHTML()` with a DOMPurify fallback matching native defaults, and persisted chats and MCP configs are written with `0600` file permissions.
