#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
APPS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/512x512/apps"

mkdir -p "$BIN_DIR" "$APPS_DIR" "$ICON_DIR"

cp "$APP_DIR/assets/brand/png/xall-icon-512.png" "$ICON_DIR/xall-desktop.png"

cat > "$BIN_DIR/xall-desktop" <<EOF
#!/usr/bin/env bash
set -euo pipefail
APP_DIR="$APP_DIR"
ELECTRON_BIN="\$APP_DIR/node_modules/.bin/electron"
if [[ ! -x "\$ELECTRON_BIN" ]]; then
  echo "xall-desktop: electron binary not found. Run 'bun install && bun run build' in \$APP_DIR." >&2
  exit 1
fi
exec "\$ELECTRON_BIN" "\$APP_DIR" \\
  --ozone-platform=wayland \\
  --enable-features=UseOzonePlatform,WaylandWindowDecorations \\
  "\$@"
EOF
chmod +x "$BIN_DIR/xall-desktop"

cat > "$APPS_DIR/xall-desktop.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=XaLL Desktop
Comment=Local Linux/Wayland AI workspace for XaLLmi LeM, XaLLmi HoM, XaLLbi IoN, and XaLLbi CoM
Exec=$BIN_DIR/xall-desktop %U
Icon=xall-desktop
Terminal=false
Categories=Development;Utility;
StartupWMClass=xall-desktop
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
fi

echo "Installed launcher: $BIN_DIR/xall-desktop"
echo "Installed desktop entry: $APPS_DIR/xall-desktop.desktop"
echo "Installed icon: $ICON_DIR/xall-desktop.png"
