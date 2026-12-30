#!/usr/bin/env bash
set -euo pipefail

mode="${1:-}"
if [[ "$mode" != "deb" && "$mode" != "appimage" ]]; then
  echo "Usage: verify-linux-arm64.sh <deb|appimage>" >&2
  exit 1
fi

version=$(node -p "require('./package.json').version")
unpacked="dist/linux-arm64-unpacked"
executable="$unpacked/token-monitor"
modules="$unpacked/resources/app.asar.unpacked/node_modules"
scanner="$modules/@tokscale/cli-linux-arm64-gnu/bin/tokscale"
koffi="$modules/@koromix/koffi-linux-arm64/linux_arm64/koffi.node"

check_aarch64_elf() {
  local target="$1"
  test -f "$target"
  readelf -h "$target" | grep -Eq 'Machine:[[:space:]]+AArch64'
  echo "Verified AArch64 ELF: $target"
}

test -x "$executable"
test -x "$scanner"
check_aarch64_elf "$executable"
check_aarch64_elf "$scanner"
check_aarch64_elf "$koffi"

if [[ "$(uname -m)" == "aarch64" ]]; then
  "$scanner" --version
  ELECTRON_RUN_AS_NODE=1 "$executable" -e 'if (process.arch !== "arm64" || !process.versions.electron) process.exit(1)'
fi

test -s dist/latest-linux-arm64.yml

if [[ "$mode" == "deb" ]]; then
  deb="dist/Token-Monitor-$version-arm64.deb"
  test -s "$deb"
  test "$(dpkg-deb -f "$deb" Package)" = token-monitor
  test "$(dpkg-deb -f "$deb" Version)" = "$version"
  test "$(dpkg-deb -f "$deb" Architecture)" = arm64
  echo "Verified Debian arm64 package: $deb"
else
  appimage="dist/Token-Monitor-$version-arm64.AppImage"
  test -s "$appimage"
  test -x "$appimage"
  check_aarch64_elf "$appimage"
  echo "Verified AppImage arm64 package: $appimage"
fi
