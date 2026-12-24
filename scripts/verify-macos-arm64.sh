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
  scanner="$app/Contents/Resources/app.asar.unpacked/node_modules/@tokscale/cli-darwin-arm64/bin/tokscale"
  test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist")" = "$version"
  test "$(lipo -archs "$executable")" = arm64
  test "$(lipo -archs "$scanner")" = arm64
  codesign --verify --deep --strict --verbose=2 "$app"
  codesign -dv --verbose=4 "$app" 2>&1 | grep '^Signature=adhoc$'
  "$scanner" --version
  ELECTRON_RUN_AS_NODE=1 "$executable" -e 'if (process.arch !== "arm64" || !process.versions.electron) process.exit(1)'
done
