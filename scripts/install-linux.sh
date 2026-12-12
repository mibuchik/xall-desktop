#!/usr/bin/env bash
set -euo pipefail

REPO="mibuchik/xall-desktop"
TAG="${1:-latest}"
BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
APPS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/xall-desktop"

if [[ "$(uname -s)" != "Linux" || "$(uname -m)" != "x86_64" ]]; then
  echo "xall-desktop installer currently ships prebuilt Linux x86_64 AppImages." >&2
  echo "Build from source: https://github.com/$REPO" >&2
  exit 1
fi

if [[ "$TAG" == "latest" ]]; then
  TAG="$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" | sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)"
fi
VER="${TAG#v}"
ASSET="XaLL-Desktop-${VER}-linux-x86_64.AppImage"
BASE="https://github.com/$REPO/releases/download/$TAG"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "[xall-desktop] Downloading $ASSET ($TAG)..."
curl -fsSL "$BASE/SHA256SUMS.txt" -o "$TMP_DIR/SHA256SUMS.txt"
curl -fsSL "$BASE/$ASSET" -o "$TMP_DIR/$ASSET"

EXPECTED="$(grep " $ASSET\$" "$TMP_DIR/SHA256SUMS.txt" | awk '{print $1}')"
ACTUAL="$(sha256sum "$TMP_DIR/$ASSET" | awk '{print $1}')"
if [[ -z "$EXPECTED" || "$EXPECTED" != "$ACTUAL" ]]; then
  echo "SHA-256 verification failed! expected=$EXPECTED actual=$ACTUAL" >&2
  exit 1
fi

mkdir -p "$BIN_DIR" "$APPS_DIR" "$APP_DIR"
install -m 755 "$TMP_DIR/$ASSET" "$APP_DIR/$ASSET"

cat > "$BIN_DIR/xall-desktop" <<EOF
#!/usr/bin/env bash
set -euo pipefail
EXTRA=()
if [[ -n "\${WAYLAND_DISPLAY:-}" ]]; then
  EXTRA=(--ozone-platform=wayland --enable-features=UseOzonePlatform,WaylandWindowDecorations)
fi
exec "$APP_DIR/$ASSET" "\${EXTRA[@]}" "\$@"
EOF
chmod +x "$BIN_DIR/xall-desktop"

cat > "$APPS_DIR/xall-desktop.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=XaLL Desktop
Comment=Local AI workspace for XaLLmi LeM/HoM and XaLLbi IoN/CoM
Exec=$BIN_DIR/xall-desktop %U
Terminal=false
Categories=Development;Utility;
StartupWMClass=xall-desktop
EOF

echo "[xall-desktop] Installed $TAG (SHA-256 verified) -> $BIN_DIR/xall-desktop"
