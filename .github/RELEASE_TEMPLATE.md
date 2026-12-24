# English

## What's changed

<!-- app-update-notes:en:start -->
### Added

- Token Monitor now runs on Apple Silicon Macs with macOS 13 or later. Download the arm64 DMG or ZIP for the desktop app.

### Fixed

- On Windows, checking the Antigravity version no longer keeps its app.asar file locked. Automatic account switching pauses while the installer runs.
- Background quota checks and warmups stop when the Antigravity CLI requests sign-in, avoiding repeated browser windows.
- Antigravity 2.40+ can switch accounts with a legacy session. Unified sessions use the matching OAuth client and resume automatic switching after sign-in.
<!-- app-update-notes:en:end -->

## Download

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-arm64.zip)
- **Windows Installer** — [Token-Monitor-Setup-0.122.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-Setup-0.122.1.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.122.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.122.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.122.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-x86_64.AppImage)

The arm64 app was cross-built on an Intel Mac. Its architecture and signature were checked without running it on Apple Silicon. It uses an ad-hoc signature and has no Apple notarization. macOS may block first launch. Open the DMG and drag Token Monitor to Applications. Use View release for manual updates. This build omits the WidgetKit extension.

Windows builds are unsigned and may show an unknown publisher warning. Check downloads against [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/SHA256SUMS).

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 新增

- 新增适用于 Apple Silicon 的 macOS 13 及以上版本桌面应用，提供 arm64 DMG 和 ZIP 两种下载格式。

### 修复

- Windows 下检查 Antigravity 版本后会释放 app.asar 文件，避免阻塞更新。安装程序运行期间会暂停自动切号。
- 后台查询额度或预热时，遇到 Antigravity CLI 登录提示即停止，避免反复弹出浏览器登录页。
- Antigravity 2.40 及以上版本的旧式会话可以正常切号。统一会话会使用匹配的 OAuth 客户端，完成登录后可恢复自动切号。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-arm64.zip)
- **Windows 安装版** — [Token-Monitor-Setup-0.122.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-Setup-0.122.1.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.122.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.122.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.122.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-x86_64.AppImage)

Mac 版在 Intel Mac 上交叉打包为 arm64，已校验架构和签名，尚未在 Apple Silicon 上运行验收。应用使用 ad-hoc 签名，未经 Apple 公证，首次打开可能受系统限制。打开 DMG，将应用拖入“应用程序”。后续通过“查看 release”手动更新。本版不含 WidgetKit 扩展。

Windows 版未签名，系统可能提示发布者未知。请对照 [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/SHA256SUMS) 核对下载文件。

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 新增

- 支援搭載 Apple Silicon 且執行 macOS 13 以上版本的 Mac，提供 arm64 DMG 與 ZIP 兩種桌面版下載格式。

### 修復

- Windows 檢查 Antigravity 版本後會釋放 app.asar 檔案，避免阻擋更新。安裝程式執行時會暫停自動切換帳號。
- 背景查詢額度或預熱時，若 Antigravity CLI 要求登入便會停止，避免反覆開啟瀏覽器登入頁。
- Antigravity 2.40 以上版本的舊式工作階段可正常切換帳號。統一工作階段會使用對應的 OAuth 用戶端，登入後可恢復自動切換。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-arm64.zip)
- **Windows 安裝版** — [Token-Monitor-Setup-0.122.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-Setup-0.122.1.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.122.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.122.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.122.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-x86_64.AppImage)

Mac 版在 Intel Mac 上交叉打包為 arm64，已檢查架構和簽章，尚未在 Apple Silicon 上執行驗收。應用程式使用 ad-hoc 簽章，未經 Apple 公證，首次開啟時可能受到系統限制。請手動更新。本版不含 WidgetKit 延伸功能。

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가

- macOS 13 이상을 실행하는 Apple Silicon Mac용 데스크톱 앱을 arm64 DMG와 ZIP으로 제공합니다.

### 수정

- Windows에서 Antigravity 버전을 확인한 뒤 app.asar 파일 잠금을 해제합니다. 설치 프로그램이 실행되는 동안 자동 계정 전환을 일시 중지합니다.
- 백그라운드 할당량 확인과 워밍업 중 Antigravity CLI가 로그인을 요청하면 작업을 중지하여 브라우저가 반복해서 열리지 않도록 했습니다.
- Antigravity 2.40 이상의 기존 세션에서도 계정을 전환할 수 있습니다. 통합 세션은 알맞은 OAuth 클라이언트를 사용하며 로그인 후 자동 전환을 재개합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-arm64.zip)
- **Windows 설치 버전** — [Token-Monitor-Setup-0.122.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-Setup-0.122.1.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.122.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.122.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.122.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-x86_64.AppImage)

Intel Mac에서 arm64용으로 빌드하여 아키텍처와 서명을 확인했습니다. Apple Silicon 실행 테스트는 진행하지 않았습니다. Mac 앱은 임시 서명되었으며 Apple 공증을 받지 않아 첫 실행이 차단될 수 있습니다. 수동으로 업데이트해 주세요. WidgetKit 확장은 포함되지 않습니다.

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加

- macOS 13 以降の Apple Silicon 搭載 Mac 向けに、デスクトップ版の arm64 DMG と ZIP を用意しました。

### 修正

- Windows で Antigravity のバージョンを確認した後に app.asar のロックを解放し、更新を妨げないようにしました。インストーラの実行中はアカウントの自動切り替えを一時停止します。
- バックグラウンドでの残量確認やウォームアップ中に Antigravity CLI がログインを求めると処理を終了し、ブラウザが繰り返し開くのを防ぎます。
- Antigravity 2.40 以降の従来のセッションでもアカウントを切り替えられます。統合セッションでは対応する OAuth クライアントを使い、ログイン後に自動切り替えを再開します。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-arm64.zip)
- **Windows インストーラー** — [Token-Monitor-Setup-0.122.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-Setup-0.122.1.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.122.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.122.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.122.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.122.1/Token-Monitor-0.122.1-x86_64.AppImage)

Intel Mac で arm64 向けにビルドし、アーキテクチャと署名を確認しました。Apple Silicon での動作は未確認です。Mac 版はアドホック署名で、Apple の公証を受けていないため、初回起動が制限される場合があります。更新は手動で行ってください。WidgetKit 拡張は含まれません。

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.121.3...v0.122.1">v0.121.3...v0.122.1</a></summary>

<!-- github-generated-release-notes -->

</details>
