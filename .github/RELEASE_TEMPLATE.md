# English

## What's changed

<!-- app-update-notes:en:start -->
### Added

- Native **Linux arm64** packages are now published alongside x64 builds, including both Debian (`.deb`) and portable `AppImage` installers.
- Linux arm64 releases include a dedicated `latest-linux-arm64.yml` updater feed so AppImage updates and Debian release checks target the matching architecture.

### Improved

- Release packaging verifies Linux arm64 ELF architecture and runs native arm64 checks on the bundled Electron and Tokscale binaries before publication.
<!-- app-update-notes:en:end -->

## Download

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.zip)
- **Windows Installer** — [Token-Monitor-Setup-0.128.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-Setup-0.128.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.128.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.128.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.128.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.128.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.128.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.AppImage)

The arm64 macOS app was cross-built on an Intel Mac. Its architecture and signature were checked without running it on Apple Silicon. It uses an ad-hoc signature and has no Apple notarization. macOS may block first launch. Open the DMG and drag Token Monitor to Applications. Use View release for manual updates. This build omits the WidgetKit extension.

Windows builds are unsigned and may show an unknown publisher warning. Check downloads against [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/SHA256SUMS).

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 新增

- 新增原生 **Linux arm64** 正式发布包，同步提供 Debian（`.deb`）安装包与便携 `AppImage`。
- Linux arm64 发布附带独立的 `latest-linux-arm64.yml` 更新元数据，AppImage 应用内更新与 Debian 版本检查会自动匹配对应架构。

### 改进

- 发布流程会在原生 arm64 环境中校验打包产物的 `AArch64` ELF 架构，并自检内置 Electron 与 Tokscale 扫描器后再公开附件。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.zip)
- **Windows 安装版** — [Token-Monitor-Setup-0.128.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-Setup-0.128.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.128.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.128.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.128.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.128.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.128.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包为 arm64，已校验架构和签名，尚未在 Apple Silicon 上运行验收。应用使用 ad-hoc 签名，未经 Apple 公证，首次打开可能受系统限制。打开 DMG，将应用拖入“应用程序”。后续通过“查看 release”手动更新。本版不含 WidgetKit 扩展。

Windows 版未签名，系统可能提示发布者未知。请对照 [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/SHA256SUMS) 核对下载文件。

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 新增

- 新增原生 **Linux arm64** 正式發布套件，同步提供 Debian（`.deb`）安裝套件與便攜 `AppImage`。
- Linux arm64 版本附帶獨立的 `latest-linux-arm64.yml` 更新中繼資料，AppImage 應用程式內更新與 Debian 版本檢查會自動對應相同架構。

### 改進

- 發布流程會在原生 arm64 環境中驗證打包產物的 `AArch64` ELF 架構，並自我檢查內建 Electron 與 Tokscale 掃描器後再公開附件。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.zip)
- **Windows 安裝版** — [Token-Monitor-Setup-0.128.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-Setup-0.128.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.128.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.128.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.128.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.128.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.128.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包為 arm64，已檢查架構和簽章，尚未在 Apple Silicon 上執行驗收。應用程式使用 ad-hoc 簽章，未經 Apple 公證，首次開啟時可能受到系統限制。請手動更新。本版不含 WidgetKit 延伸功能。

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가

- 이제 x64 빌드와 함께 네이티브 **Linux arm64** Debian(`.deb`) 및 포터블 `AppImage` 패키지가 함께 배포됩니다.
- Linux arm64 배포판에는 전용 `latest-linux-arm64.yml` 업데이트 피드가 포함되어 AppImage 인앱 업데이트와 Debian 버전 확인이 일치하는 아키텍처를 선택합니다.

### 개선

- 릴리스 패키징 단계에서 Linux arm64 ELF 아키텍처를 검증하고 내장 Electron 및 Tokscale 바이너리의 네이티브 실행 확인을 거친 뒤 공개합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.zip)
- **Windows 설치 버전** — [Token-Monitor-Setup-0.128.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-Setup-0.128.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.128.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.128.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.128.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.128.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.128.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.AppImage)

Intel Mac에서 arm64용으로 빌드하여 아키텍처와 서명을 확인했습니다. Apple Silicon 실행 테스트는 진행하지 않았습니다. Mac 앱은 임시 서명되었으며 Apple 공증을 받지 않아 첫 실행이 차단될 수 있습니다. 수동으로 업데이트해 주세요. WidgetKit 확장은 포함되지 않습니다.

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加

- x64 版に加えて、ネイティブ **Linux arm64** 向けの Debian（`.deb`）およびポータブル `AppImage` パッケージを公開するようになりました。
- Linux arm64 リリースには専用の `latest-linux-arm64.yml` メタデータが付属し、AppImage のアプリ内更新と Debian の更新確認が対応するアーキテクチャを参照します。

### 改善

- リリースビルド時に Linux arm64 の ELF アーキテクチャを検証し、同梱された Electron と Tokscale バイナリのネイティブ実行確認を行ってから公開します。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.zip)
- **Windows インストーラー** — [Token-Monitor-Setup-0.128.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-Setup-0.128.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.128.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.128.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.128.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.128.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.128.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.0/Token-Monitor-0.128.0-arm64.AppImage)

Intel Mac で arm64 向けにビルドし、アーキテクチャと署名を確認しました。Apple Silicon での動作は未確認です。Mac 版はアドホック署名で、Apple の公証を受けていないため、初回起動が制限される場合があります。更新は手動で行ってください。WidgetKit 拡張は含まれません。

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.127.0...v0.128.0">v0.127.0...v0.128.0</a></summary>

<!-- github-generated-release-notes -->

</details>
