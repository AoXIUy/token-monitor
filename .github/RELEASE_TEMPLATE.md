# English

## What's changed

<!-- app-update-notes:en:start -->
### Fixed

- **Unified keyring OAuth fallback:** Registers Antigravity's second official Google desktop OAuth client (`antigravity_gcp`) as a built-in fallback while keeping environment overrides higher priority, fixing `401 Unauthorized` refresh failures when scanning or importing Antigravity 2.40+ `antigravity-unified` keyring accounts.
- **Import failure diagnostics:** Preserves OAuth error codes such as `unauthorized_client` in token refresh failure messages and displays the first failure reason directly in partial-failure import toasts.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.119.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-Setup-0.119.2.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.119.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.119.2-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.2-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.119.2-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.119.2-x86_64.AppImage` then run it.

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

- **统一密钥环 OAuth 客户端回退：** 内置注册 Antigravity 的第二套官方 Google 桌面端 OAuth 客户端（`antigravity_gcp`）作为默认回退（显式环境变量仍优先覆盖），修复扫描与导入 Antigravity 2.40+ `antigravity-unified` 系统密钥环账号时因客户端不匹配导致 `401 Unauthorized` 失败的问题。
- **导入失败诊断提示：** 在 OAuth 刷新失败消息中保留具体错误码（如 `unauthorized_client`），并在部分导入失败的弹窗提示中直接附带第一条失败原因。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.119.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-Setup-0.119.2.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.119.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.119.2-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.2-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.119.2-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.119.2-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.119.1...v0.119.2">v0.119.1...v0.119.2</a></summary>

<!-- github-generated-release-notes -->

</details>

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 修復

- **統一金鑰圈 OAuth 用戶端回退：** 內建註冊 Antigravity 的第二套官方 Google 桌面端 OAuth 用戶端（`antigravity_gcp`）作為預設回退（明確的環境變數仍優先覆蓋），修復掃描與匯入 Antigravity 2.40+ `antigravity-unified` 系統金鑰圈帳號時因用戶端不符導致 `401 Unauthorized` 失敗的問題。
- **匯入失敗診斷提示：** 在 OAuth 重新整理失敗訊息中保留具體錯誤碼（例如 `unauthorized_client`），並在部分匯入失敗的提示訊息中直接附帶第一筆失敗原因。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.119.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-Setup-0.119.2.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.119.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.119.2-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.2-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 수정

- **통합 키링 OAuth 클라이언트 폴백:** Antigravity의 두 번째 공식 Google 데스크톱 OAuth 클라이언트(`antigravity_gcp`)를 내장 기본 폴백으로 등록하면서 환경 변수 재정의 우선순위를 유지해, Antigravity 2.40+ `antigravity-unified` 시스템 키링 계정을 스캔하거나 가져올 때 발생하던 `401 Unauthorized` 갱신 실패를 수정했습니다.
- **가져오기 실패 진단 안내:** 토큰 갱신 실패 메시지에 `unauthorized_client` 같은 OAuth 오류 코드를 유지하고, 일부 가져오기 실패 토스트에 첫 번째 실패 사유를 함께 표시합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.119.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-Setup-0.119.2.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.119.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.119.2-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.2-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 修正

- **統合キーリングの OAuth クライアントフォールバック:** Antigravity の 2 つ目の公式 Google デスクトップ OAuth クライアント（`antigravity_gcp`）を環境変数による上書き優先を保ったまま組み込みフォールバックとして登録し、Antigravity 2.40+ の `antigravity-unified` キーリングアカウントをスキャン・インポートする際に発生していた `401 Unauthorized` 更新エラーを修正しました。
- **インポート失敗時の診断表示:** トークン更新の失敗メッセージに `unauthorized_client` などの OAuth エラーコードを保持し、一部失敗時のトースト通知に最初の失敗理由を併記するようにしました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.119.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-Setup-0.119.2.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.119.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.119.2-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.2-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.2/Token-Monitor-0.119.2-x86_64.AppImage)

</details>

</details>
