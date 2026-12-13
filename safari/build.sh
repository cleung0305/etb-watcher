#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/dist"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp safari/{project.yml,*.swift,Sandbox.entitlements} "$work/"
version=$(python3 safari/stage.py "$work/Web")
cd "$work"
mkdir Watcher.iconset
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" Web/icon128.png --out "Watcher.iconset/icon_${size}x${size}.png" >/dev/null
  sips -z "$((2*size))" "$((2*size))" Web/icon128.png --out "Watcher.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns Watcher.iconset
xcodegen generate
xcodebuild -project ETBWatcher.xcodeproj -scheme ETBWatcher -configuration Release \
  -destination 'generic/platform=macOS' -derivedDataPath "$work/Derived" \
  ARCHS="arm64 x86_64" ONLY_ACTIVE_ARCH=NO MARKETING_VERSION="$version" \
  CURRENT_PROJECT_VERSION="${GITHUB_RUN_NUMBER:-1}" CODE_SIGNING_ALLOWED=NO build

mkdir image
app="image/ETB Watcher.app"
ditto "Derived/Build/Products/Release/ETB Watcher.app" "$app"
ext="$app/Contents/PlugIns/SafariExtension.appex"
for file in Web/*; do
  cmp "$file" "$ext/Contents/Resources/$(basename "$file")"
done
for bundle in "$ext" "$app"; do
  info="$bundle/Contents/Info.plist"
  plutil -lint "$info"
  binary=$(plutil -extract CFBundleExecutable raw "$info")
  lipo "$bundle/Contents/MacOS/$binary" -verify_arch arm64 x86_64
  codesign --force --sign - --entitlements Sandbox.entitlements "$bundle"
done
codesign --verify --deep --strict --verbose=2 "$app"
ln -s /Applications image/Applications
mkdir -p "$out"
dmg=ETB-Watcher-Safari.dmg
hdiutil create -volname "ETB Watcher" -srcfolder image -format UDZO -ov "$out/$dmg"
cd "$out"
hdiutil verify "$dmg"
shasum -a 256 "$dmg" > "$dmg.sha256"
