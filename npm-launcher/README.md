# `xall-desktop` (npm launcher)

One-command cross-platform installer & launcher for **[XaLL Desktop](https://github.com/mibuchik/xall-desktop)** (Linux x64 & Windows x64).

```bash
npx xall-desktop
# or install globally:
npm install -g xall-desktop
xall-desktop
```

On first run, downloads the official prebuilt release (`AppImage` on Linux, portable bundle on Windows, or `--install-setup` for Windows NSIS `Setup.exe`), verifies its **SHA-256** checksum against `SHA256SUMS.txt` from GitHub Releases, caches it locally, and launches the app.

Licensed under **GNU AGPL-3.0-or-later**.
