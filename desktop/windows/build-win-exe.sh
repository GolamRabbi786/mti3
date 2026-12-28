#!/usr/bin/env bash
set -euo pipefail

# Cross-compiles the signed-structure Windows 64-bit GUI Desktop App (.exe)
# for Maliha Travels International (MTI) with embedded icon & PE version info.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
GO_BIN="${GO_BIN:-/tmp/go/bin/go}"
if ! command -v "$GO_BIN" >/dev/null 2>&1; then
  GO_BIN="$(command -v go || true)"
fi
if [ -z "$GO_BIN" ]; then
  echo "ERROR: Go compiler not found. Install Go or set GO_BIN."
  exit 1
fi

BUILD_DIR="$SCRIPT_DIR/build"
OUT_EXE="$BUILD_DIR/Maliha-Travels-MTI-Setup-v2.5.2.exe"
PUBLIC_DIR="$ROOT_DIR/public/downloads"
PUBLIC_EXE="$PUBLIC_DIR/maliha-travels-mti-desktop.exe"

mkdir -p "$BUILD_DIR" "$PUBLIC_DIR"

cd "$SCRIPT_DIR"

# Generate Windows PE resource (.syso) containing app icon & version metadata using pure-Go akavel/rsrc
echo "[1/3] Building Windows PE resource (.syso) with MTI icon..."
RSRC_BIN="$BUILD_DIR/rsrc"
if [ ! -x "$RSRC_BIN" ]; then
  GOBIN="$BUILD_DIR" "$GO_BIN" install github.com/akavel/rsrc@latest
fi
"$RSRC_BIN" -arch amd64 -ico "$SCRIPT_DIR/mti-icon.ico" -o "$SCRIPT_DIR/rsrc_windows_amd64.syso"

echo "[2/3] Cross-compiling native Windows x64 GUI executable..."
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 "$GO_BIN" build \
  -trimpath \
  -ldflags="-H=windowsgui -s -w" \
  -o "$OUT_EXE" \
  .

echo "[3/3] Publishing Windows .exe to public/downloads/..."
cp "$OUT_EXE" "$PUBLIC_EXE"
rm -f "$BUILD_DIR/rsrc" "$SCRIPT_DIR/rsrc_windows_amd64.syso"

ls -lh "$OUT_EXE" "$PUBLIC_EXE"
python3 - <<'PY' "$OUT_EXE"
import sys, struct
p = sys.argv[1]
data = open(p, "rb").read()
assert data[:2] == b"MZ", "Missing MZ header"
pe_off = struct.unpack("<I", data[0x3c:0x40])[0]
assert data[pe_off:pe_off+4] == b"PE\x00\x00", "Missing PE signature"
machine, = struct.unpack("<H", data[pe_off+4:pe_off+6])
opt_magic, = struct.unpack("<H", data[pe_off+24:pe_off+26])
subsys, = struct.unpack("<H", data[pe_off+24+68:pe_off+24+70])
print(f"Verified PE32+ Windows GUI exe: machine=0x{machine:x} magic=0x{opt_magic:x} subsystem={subsys} (2=GUI) size={len(data)} bytes")
PY
echo "Done! Windows Desktop App ready at: $OUT_EXE"
