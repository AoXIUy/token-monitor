# English

## What's changed

<!-- app-update-notes:en:start -->
### Fixed

- **Default-profile Antigravity 2.42+ desktop detection:** Inherits `--user-data-dir` from owned Chromium GPU/renderer helper processes when the main Antigravity launcher starts with the default profile, matches default profiles consistently across restarts and cold starts while preserving strict custom-profile isolation, and explicitly recognizes `sidecar_sdk` helper processes.
- **Linux AppImage restart environment isolation:** Strips `$APPDIR` paths from `LD_LIBRARY_PATH` alongside AppImage launcher variables (`APPIMAGE`, `APPDIR`, `OWD`, `ARGV0`, `APPIMAGE_EXTRACT_AND_RUN`) before restarting Antigravity desktop from a Token Monitor AppImage.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.121.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-Setup-0.121.3.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.121.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.121.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.121.3-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.121.3-x86_64.AppImage` then run it.

### Other notes

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale is bundled with this app and updated through Token Monitor releases. See **Settings → General → Advanced → Tokscale** for the version and fork build identifier. Tokscale is MIT, open-source: https://github.com/junhoyeo/tokscale

</details>

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 修复

- **默认配置启动的 Antigravity 2.42+ 桌面端识别：** 当主进程以默认配置启动且命令行不带 `--user-data-dir` 时，自动从直属 GPU/渲染子进程继承该配置路径，在重启与冷启动早期稳定匹配默认配置（同时保持自定义 `--user-data-dir` 实例的严格隔离），并显式识别 `sidecar_sdk` 子进程。
- **Linux AppImage 重启环境隔离：** 从 Token Monitor AppImage 重启 Antigravity 桌面端前，彻底剥离 `LD_LIBRARY_PATH` 中的 `$APPDIR` 挂载目录以及 `APPIMAGE`、`APPDIR`、`OWD`、`ARGV0`、`APPIMAGE_EXTRACT_AND_RUN` 环境变量，避免动态库污染。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.121.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-Setup-0.121.3.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.121.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.121.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.121.3-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.121.3-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 修復

- **預設設定檔啟動的 Antigravity 2.42+ 桌面端識別：** 當主行程以預設設定檔啟動且命令列未帶 `--user-data-dir` 時，自動從直屬 GPU/算繪子行程繼承設定路徑，在重啟與冷啟動早期穩定比對預設設定檔（同時維持自訂 `--user-data-dir` 實例的嚴格隔離），並明確識別 `sidecar_sdk` 輔助行程。
- **Linux AppImage 重啟環境隔離：** 從 Token Monitor AppImage 重啟 Antigravity 桌面端前，移除 `LD_LIBRARY_PATH` 中的 `$APPDIR` 掛載路徑以及 `APPIMAGE`、`APPDIR`、`OWD`、`ARGV0`、`APPIMAGE_EXTRACT_AND_RUN` 環境變數，避免動態函式庫衝突。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.121.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-Setup-0.121.3.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.121.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.121.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 수정

- **기본 프로필로 실행된 Antigravity 2.42+ 데스크톱 감지:** 기본 프로필 실행 시 메인 프로세스 인자에 `--user-data-dir`가 없더라도 하위 GPU/렌더러 도우미 프로세스에서 경로를 상속해 재시작 및 콜드 스타트 중 기본 프로필을 안정적으로 일치시키며(사용자 지정 `--user-data-dir` 격리 유지), `sidecar_sdk` 도우미 프로세스를 명시적으로 식별합니다.
- **Linux AppImage 재시작 환경 격리:** Token Monitor AppImage에서 Antigravity 데스크톱을 재시작하기 전에 `LD_LIBRARY_PATH`의 `$APPDIR` 항목과 AppImage 실행 환경 변수(`APPIMAGE`, `APPDIR`, `OWD`, `ARGV0`, `APPIMAGE_EXTRACT_AND_RUN`)를 제거합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.121.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-Setup-0.121.3.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.121.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.121.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 修正

- **デフォルトプロファイルで起動した Antigravity 2.42+ デスクトップの検出:** メインプロセスの引数に `--user-data-dir` がない既定プロファイル起動でも配下の GPU/レンダラー補助プロセスからパスを引き継ぎ、再起動やコールドスタート時に一貫して一致させ（カスタム `--user-data-dir` の厳格な分離は維持）、`sidecar_sdk` 補助プロセスを明示的に認識します。
- **Linux AppImage 再起動時の環境分離:** Token Monitor AppImage から Antigravity デスクトップを再起動する前に、`LD_LIBRARY_PATH` の `$APPDIR` 項目と AppImage 関連の環境変数（`APPIMAGE`、`APPDIR`、`OWD`、`ARGV0`、`APPIMAGE_EXTRACT_AND_RUN`）を除去します。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.121.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-Setup-0.121.3.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.121.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.121.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.3/Token-Monitor-0.121.3-x86_64.AppImage)

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.121.2...v0.121.3">v0.121.2...v0.121.3</a></summary>

<!-- github-generated-release-notes -->

</details>
