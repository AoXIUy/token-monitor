# English

## What's changed

<!-- app-update-notes:en:start -->
### Fixed

- **Antigravity Account Manager** desktop switches (`switchAccount` and `switchBestAccount`) now return strictly structured-cloneable IPC results instead of forwarding the internal `launchHandle` closure object across Electron IPC, fixing the `An object could not be cloned` error after verified Classic desktop restarts.
<!-- app-update-notes:en:end -->

## Download

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.zip)
- **Windows Installer** — [Token-Monitor-Setup-0.131.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-Setup-0.131.1.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.131.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.131.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.131.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.131.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.131.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.AppImage)

The arm64 macOS app was cross-built on an Intel Mac. Its architecture and signature were checked without running it on Apple Silicon. It uses an ad-hoc signature and has no Apple notarization. macOS may block first launch. Open the DMG and drag Token Monitor to Applications. Use View release for manual updates. This build omits the WidgetKit extension.

Windows builds are unsigned and may show an unknown publisher warning. Check downloads against [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/SHA256SUMS).

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 修复

- 修复 **Antigravity 账户管理**桌面端切换账号（`switchAccount` / `switchBestAccount`）完成核验后将主进程内部含闭包函数的 `launchHandle` 透传过 Electron IPC 导致的 `An object could not be cloned` 报错，现仅返回严格可结构化克隆的切换结果字段。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.zip)
- **Windows 安装版** — [Token-Monitor-Setup-0.131.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-Setup-0.131.1.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.131.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.131.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.131.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.131.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.131.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包为 arm64，已校验架构和签名，尚未在 Apple Silicon 上运行验收。应用使用 ad-hoc 签名，未经 Apple 公证，首次打开可能受系统限制。打开 DMG，将应用拖入“应用程序”。后续通过“查看 release”手动更新。本版不含 WidgetKit 扩展。

Windows 版未签名，系统可能提示发布者未知。请对照 [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/SHA256SUMS) 核对下载文件。

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 修復

- 修復 **Antigravity 帳戶管理**桌面端切換帳號（`switchAccount` / `switchBestAccount`）完成驗證後將主程序內部含閉包函式的 `launchHandle` 透傳過 Electron IPC 導致的 `An object could not be cloned` 錯誤，現僅回傳嚴格可結構化複製的切換結果欄位。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.zip)
- **Windows 安裝版** — [Token-Monitor-Setup-0.131.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-Setup-0.131.1.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.131.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.131.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.131.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.131.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.131.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包為 arm64，已檢查架構和簽章，尚未在 Apple Silicon 上執行驗收。應用程式使用 ad-hoc 簽章，未經 Apple 公證，首次開啟時可能受到系統限制。請手動更新。本版不含 WidgetKit 延伸功能。

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 수정

- **Antigravity 계정 관리자** 데스크톱 전환(`switchAccount` 및 `switchBestAccount`)이 검증을 마친 뒤 내부 클로저 함수가 포함된 `launchHandle` 객체를 Electron IPC로 그대로 반환해 `An object could not be cloned` 오류가 나던 문제를 수정하고, 구조화 복제가 가능한 결과 필드만 반환하도록 했습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.zip)
- **Windows 설치 버전** — [Token-Monitor-Setup-0.131.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-Setup-0.131.1.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.131.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.131.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.131.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.131.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.131.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.AppImage)

Intel Mac에서 arm64용으로 빌드하여 아키텍처와 서명을 확인했습니다. Apple Silicon 실행 테스트는 진행하지 않았습니다. Mac 앱은 임시 서명되었으며 Apple 공증을 받지 않아 첫 실행이 차단될 수 있습니다. 수동으로 업데이트해 주세요. WidgetKit 확장은 포함되지 않습니다.

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 修正

- **Antigravity アカウント管理**のデスクトップ切替（`switchAccount` / `switchBestAccount`）で検証完了後に内部クロージャ関数を含む `launchHandle` がそのまま Electron IPC を経由して返され `An object could not be cloned` エラーになる問題を修正し、構造化複製可能な結果フィールドのみを返すようにしました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.zip)
- **Windows インストーラー** — [Token-Monitor-Setup-0.131.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-Setup-0.131.1.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.131.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.131.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.131.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.131.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.131.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.1/Token-Monitor-0.131.1-arm64.AppImage)

Intel Mac で arm64 向けにビルドし、アーキテクチャと署名を確認しました。Apple Silicon での動作は未確認です。Mac 版はアドホック署名で、Apple の公証を受けていないため、初回起動が制限される場合があります。更新は手動で行ってください。WidgetKit 拡張は含まれません。

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.131.0...v0.131.1">v0.131.0...v0.131.1</a></summary>

<!-- github-generated-release-notes -->

</details>
