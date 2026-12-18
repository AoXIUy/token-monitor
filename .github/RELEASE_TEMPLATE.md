# English

## What's changed

<!-- app-update-notes:en:start -->
### Fixed

- **Unified consumer account tier & daily quota:** Sends `X-Aicode-Account-Track: consumer` when retrying Daily Cloud Code endpoints (`loadCodeAssist`, `fetchAvailableModels`, `retrieveUserQuotaSummary`, and ban probes) for Antigravity 2.40+ unified/GCP accounts (`aicode-consumers`), fixing misreported `FREE` tiers and inaccurate `100%` prod Gemini quotas while returning accurate consumer models and live Daily pool usage.
- **AICode license & quota fallback:** Falls back to `aicode.googleapis.com` (`fetchLicenses` / `fetchQuotaStatus`) only when Daily Cloud Code cannot supply an authoritative subscription tier or windowed quota groups, while keeping standard `antigravity_enterprise` accounts unaffected and avoiding extra calls on `401 Unauthorized`.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.119.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-Setup-0.119.3.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.119.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.119.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.119.3-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.119.3-x86_64.AppImage` then run it.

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

- **统一登录账号订阅等级与 Daily 实时额度：** 针对 Antigravity 2.40+ 统一/GCP 登录账号（`aicode-consumers`），在 Daily Cloud Code 接口（`loadCodeAssist`、`fetchAvailableModels`、`retrieveUserQuotaSummary` 及封禁探测）中携带 `X-Aicode-Account-Track: consumer` 请求头重试，修复 Ultra 等付费账号误显示为 `FREE` 以及 Gemini 额度误读 Prod 池恒为 `100%` 的问题，并准确返回实际可用的消费端模型列表与实时额度池。
- **AICode 许可与配额兜底策略：** 仅在 Daily Cloud Code 无法返回权威订阅等级或含时间窗口的配额分组时回退调用 `aicode.googleapis.com`（`fetchLicenses` / `fetchQuotaStatus`），保持标准 `antigravity_enterprise` 账号行为不变，并在 `401 Unauthorized` 时直接返回不触发多余请求。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.119.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-Setup-0.119.3.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.119.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.119.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.119.3-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.119.3-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.119.2...v0.119.3">v0.119.2...v0.119.3</a></summary>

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

- **統一登入帳號訂閱等級與 Daily 即時額度：** 針對 Antigravity 2.40+ 統一/GCP 登入帳號（`aicode-consumers`），在 Daily Cloud Code 介面（`loadCodeAssist`、`fetchAvailableModels`、`retrieveUserQuotaSummary` 與封鎖探測）中攜帶 `X-Aicode-Account-Track: consumer` 標頭重試，修復 Ultra 等付費帳號誤顯示為 `FREE` 以及 Gemini 額度誤讀 Prod 池恆為 `100%` 的問題，並準確回傳實際可用的消費端模型清單與即時額度池。
- **AICode 授權與配額備援策略：** 僅在 Daily Cloud Code 無法回傳權威訂閱等級或含時間視窗的配額分組時回退呼叫 `aicode.googleapis.com`（`fetchLicenses` / `fetchQuotaStatus`），維持標準 `antigravity_enterprise` 帳號行為不變，並在 `401 Unauthorized` 時直接返回而不觸發多餘請求。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.119.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-Setup-0.119.3.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.119.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.119.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 수정

- **통합 소비자 계정 등급 및 Daily 실시간 할당량:** Antigravity 2.40+ 통합/GCP 계정(`aicode-consumers`)에 대해 Daily Cloud Code 엔드포인트(`loadCodeAssist`, `fetchAvailableModels`, `retrieveUserQuotaSummary`, 차단 프로브)를 재시도할 때 `X-Aicode-Account-Track: consumer` 헤더를 전달해, 유료 Ultra 계정이 `FREE`로 잘못 표시되거나 Gemini 할당량이 Prod 풀의 `100%`로 잘못 표시되던 문제를 수정하고 정확한 소비자 모델 목록과 실시간 Daily 풀 사용량을 반환합니다.
- **AICode 라이선스 및 할당량 폴백:** Daily Cloud Code가 신뢰할 수 있는 구독 등급이나 시간 창 기반 할당량 그룹을 제공하지 못할 때만 `aicode.googleapis.com`(`fetchLicenses` / `fetchQuotaStatus`)으로 폴백하며, 일반 `antigravity_enterprise` 계정 동작은 유지하고 `401 Unauthorized` 응답 시 불필요한 추가 요청을 방지합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.119.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-Setup-0.119.3.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.119.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.119.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 修正

- **統合コンシューマーアカウントのプラン判定と Daily クォータ:** Antigravity 2.40+ の統合/GCP アカウント（`aicode-consumers`）向けに Daily Cloud Code エンドポイント（`loadCodeAssist`、`fetchAvailableModels`、`retrieveUserQuotaSummary`、BAN プローブ）を再試行する際 `X-Aicode-Account-Track: consumer` ヘッダーを送信するようにし、Ultra プランが `FREE` と誤判定されたり Gemini クォータが Prod プールの `100%` と誤表示されたりする問題を修正し、正確なコンシューマー向けモデル一覧とリアルタイム Daily プール残量を返すようにしました。
- **AICode ライセンス・クォータのフォールバック:** Daily Cloud Code から正規のサブスクリプションプランや時間枠付きクォータグループを取得できない場合のみ `aicode.googleapis.com`（`fetchLicenses` / `fetchQuotaStatus`）へフォールバックし、標準の `antigravity_enterprise` アカウントへの影響や `401 Unauthorized` 時の不要な追加リクエストを防ぎます。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.119.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-Setup-0.119.3.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.119.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.119.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.3/Token-Monitor-0.119.3-x86_64.AppImage)

</details>

</details>
