#!/usr/bin/env bash
set -euo pipefail

# Builds the signed Maliha Travels International (MTI) Kotlin Android APK
# directly using kotlinc + Android Build-Tools (aapt2, d8, zipalign, apksigner).
# Zero Gradle daemon overhead.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_DIR="$SCRIPT_DIR/app"
SRC_DIR="$APP_DIR/src/main/java"
RES_DIR="$APP_DIR/src/main/res"
MANIFEST="$APP_DIR/src/main/AndroidManifest.xml"

TC_DIR="${ANDROID_TOOLCHAIN_DIR:-/tmp/android-toolchain}"
JAVA_HOME="${JAVA_HOME:-$TC_DIR/amazon-corretto-17.0.21.1.2-linux-x64}"
KOTLINC="${KOTLINC:-$TC_DIR/kotlinc/bin/kotlinc}"
KOTLIN_STDLIB="${KOTLIN_STDLIB:-$TC_DIR/kotlinc/lib/kotlin-stdlib.jar}"
BUILD_TOOLS="${BUILD_TOOLS:-$TC_DIR/android-15}"
ANDROID_JAR="${ANDROID_JAR:-$TC_DIR/android-35/android.jar}"

export PATH="$JAVA_HOME/bin:$BUILD_TOOLS:$PATH"

BUILD_WORK="$APP_DIR/build/intermediate"
APK_OUT_DIR="$APP_DIR/build/outputs/apk/release"
APK_OUT="$APK_OUT_DIR/maliha-travels-mti.apk"
PUBLIC_DOWNLOAD_DIR="$ROOT_DIR/public/downloads"
PUBLIC_APK="$PUBLIC_DOWNLOAD_DIR/maliha-travels-mti.apk"

KEYSTORE_DIR="$SCRIPT_DIR/signing"
KEYSTORE="$KEYSTORE_DIR/mti-release.jks"
KEY_ALIAS="mti_release_key"
KEY_PASS="${MTI_APK_KEYSTORE_PASS:-MtiTravels2026!}"

rm -rf "$BUILD_WORK"
mkdir -p "$BUILD_WORK/res-compiled" "$BUILD_WORK/gen" "$BUILD_WORK/classes" "$BUILD_WORK/dex" "$APK_OUT_DIR" "$PUBLIC_DOWNLOAD_DIR" "$KEYSTORE_DIR"

echo "[1/7] Compiling Android resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$RES_DIR" -o "$BUILD_WORK/res-compiled/res.zip"

echo "[2/7] Linking manifest & resources + generating R.java..."
"$BUILD_TOOLS/aapt2" link \
  -o "$BUILD_WORK/unsigned-base.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$MANIFEST" \
  --java "$BUILD_WORK/gen" \
  --auto-add-overlay \
  "$BUILD_WORK/res-compiled/res.zip"

echo "[3/7] Compiling R.java with javac..."
javac --release 17 -cp "$ANDROID_JAR" -d "$BUILD_WORK/classes" \
  $(find "$BUILD_WORK/gen" -name '*.java')

echo "[4/7] Compiling Kotlin (.kt) sources with kotlinc..."
"$KOTLINC" \
  -cp "$ANDROID_JAR:$BUILD_WORK/classes" \
  -jvm-target 17 \
  -d "$BUILD_WORK/classes" \
  $(find "$SRC_DIR" -name '*.kt' | sort)

echo "[5/7] Converting JVM bytecode + kotlin-stdlib to DEX with d8..."
"$BUILD_TOOLS/d8" \
  --release \
  --min-api 24 \
  --lib "$ANDROID_JAR" \
  --output "$BUILD_WORK/dex" \
  $(find "$BUILD_WORK/classes" -name '*.class') \
  "$KOTLIN_STDLIB"

echo "[6/7] Packaging & zipaligning APK..."
cp "$BUILD_WORK/unsigned-base.apk" "$BUILD_WORK/unaligned.apk"
python3 - "$BUILD_WORK/unaligned.apk" "$BUILD_WORK/dex" <<'PY'
import glob, os, sys, zipfile
apk_path, dex_dir = sys.argv[1], sys.argv[2]
dex_files = sorted(glob.glob(os.path.join(dex_dir, "classes*.dex")))
with zipfile.ZipFile(apk_path, "a", compression=zipfile.ZIP_DEFLATED) as zf:
    for df in dex_files:
        zf.write(df, arcname=os.path.basename(df))
PY
"$BUILD_TOOLS/zipalign" -f -p 4 "$BUILD_WORK/unaligned.apk" "$BUILD_WORK/aligned.apk"

if [ ! -f "$KEYSTORE" ]; then
  echo "Generating MTI signing keystore..."
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storetype PKCS12 \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass "$KEY_PASS" \
    -keypass "$KEY_PASS" \
    -dname "CN=Maliha Travels International, OU=Mobile Engineering, O=MTI, L=Dhaka, S=Dhaka, C=BD" \
    >/dev/null 2>&1
fi

echo "[7/7] Signing & verifying APK with apksigner..."
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEY_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$APK_OUT" \
  "$BUILD_WORK/aligned.apk"

"$BUILD_TOOLS/apksigner" verify --verbose "$APK_OUT" | head -n 12
cp "$APK_OUT" "$PUBLIC_APK"

# Clean intermediate build artifacts to keep repo slim
rm -rf "$BUILD_WORK"

ls -lh "$APK_OUT" "$PUBLIC_APK"
echo "Done! Signed Kotlin APK ready at: $APK_OUT"
