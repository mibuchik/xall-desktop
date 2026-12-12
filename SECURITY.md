# Security policy

## Reporting a vulnerability

Use [GitHub private vulnerability reporting](https://github.com/mibuchik/xall-desktop/security/advisories/new). If the form is unavailable, open an issue asking for a private contact without including security details. Do not post unpatched vulnerabilities, API keys, private paths, or chat and project data in public issues.

Include the affected version or commit, the configuration needed to observe the issue, its impact, and the smallest safe set of steps to confirm it. Use a disposable workspace and redacted test data. Please allow time for investigation and coordinated disclosure before publishing details.

## Scope

Report issues in XaLL Desktop's Electron IPC, workspace file handling, Git integration, provider credential handling, artifact previews, and skill or MCP integration. For issues in a third-party provider, model, skill package, MCP server, or the separately installed `xall` CLI, contact that project's maintainer unless the desktop client contributes to the issue.

The Code CLI, explicitly approved shell commands, and approved MCP servers run with the local user's permissions. A security report should distinguish that intended access from a bypass of the app's approval or workspace controls.
