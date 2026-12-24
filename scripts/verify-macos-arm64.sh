#!/usr/bin/env bash
set -euo pipefail

version=$(node -p "require('./package.json').version")
base="dist/Token-Monitor-$version-arm64"
test -s "$base.zip.blockmap"
test -s dist/latest-mac.yml
hdiutil verify "$base.dmg"
temp=$(mktemp -d)
ditto -x -k "$base.zip" "$temp/unpacked"
hdiutil attach -readonly -nobrowse -mountpoint "$temp/image" "$base.dmg"
trap 'hdiutil detach "$temp/image"' EXIT

for dir in "$temp/unpacked" "$temp/image"; do
  app="$dir/Token Monitor.app"
  executable="$app/Contents/MacOS/Token Monitor"
  framework="$app/Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework"
  modules="$app/Contents/Resources/app.asar.unpacked/node_modules"
  scanner="$modules/@tokscale/cli-darwin-arm64/bin/tokscale"
  koffi="$modules/@koromix/koffi-darwin-arm64/darwin_arm64/koffi.node"
  test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist")" = "$version"
  test -x "$executable"
  test -x "$scanner"
  for binary in "$executable" "$framework" "$scanner" "$koffi"; do
    test "$(lipo -archs "$binary")" = arm64
    echo "Verified arm64: $binary"
  done
  codesign --verify --deep --strict --verbose=2 "$app"
  codesign -dv --verbose=4 "$app" 2>&1 | grep '^Signature=adhoc$'
  if [[ "$(uname -m)" == arm64 ]]; then
    "$scanner" --version
    ELECTRON_RUN_AS_NODE=1 "$executable" -e 'if (process.arch !== "arm64" || !process.versions.electron) process.exit(1)'
  fi
done
