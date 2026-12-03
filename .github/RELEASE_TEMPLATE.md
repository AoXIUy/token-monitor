# English

## What's changed

<!-- app-update-notes:en:start -->
### Added
- **Manual quota-cycle activation in Antigravity Account Manager:** Triggers minimal-token direct `v1internal` upstream requests for single, selected, or all eligible accounts via lightweight non-thinking models, automatically refreshes quotas afterward to surface new 5h/weekly `resetTime` countdowns, and skips pools whose cycles are already active without altering proxy traffic.
- **Google AI Plus tier and granular quota controls:** Recognizes `PLUS` (`g1-plus-tier`) and `ENTERPRISE` subscriptions across Hub snapshots and tier filters/ranking, adds persistent **Hide Claude/GPT** quota visibility toggles, and adds per-pool, per-window sorting (`Gemini 5h`, `Gemini Weekly`, `Claude/GPT 5h`, `Claude/GPT Weekly`).

### Improved
- **Quota accuracy, stale-snapshot protection, and 403 handling:** Propagates `retrieveUserQuotaSummary` 403 verification/ban classifications, preserves newer active quota buckets against older expired snapshots, filters unauthorized Claude/3P or `-disabled` models when backend groups exclude them, and ranks `Argon` ahead of `Hydrogen` in capability badges.
- **IDE credential sync and multi-environment switching:** Injects `authStateWithContextSentinelKey` and `cloudcode.userState`, syncs existing `~/.gemini/antigravity/antigravity-oauth-token` and IDE `app_storage.json` onboarding files, discovers `.config/antigravity` / `AntigravityIDE` paths cleanly, and mirrors fallback credentials into running Windows WSL distros.
- **Hardened OAuth callback server:** Ignores `/favicon.ico` and empty browser preconnect sockets so background probes never terminate active Google OAuth loopback sign-in listeners.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.111.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-Setup-0.111.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.111.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.111.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.111.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.111.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.111.0-x86_64.AppImage` then run it.

### Other notes

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale is bundled with this app and updated through Token Monitor releases. See **Settings → General → Advanced → Tokscale** for the version and fork build identifier. Tokscale is MIT, open-source: https://github.com/junhoyeo/tokscale

</details>

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 新增
- **Antigravity 账号管理手动蹬额度：** 支持为单个、勾选或全部可用账号直连上游 `v1internal` 发送极小 Token 请求，优先选取轻量化非思考模型触发 5h/周重置周期并在完成后自动刷新最新倒计时；已处于倒计时周期的额度池自动跳过且不涉及代理转发。
- **Google AI Plus 分层与细粒度筛选排序：** 支持识别 `PLUS`（`g1-plus-tier`）与 `ENTERPRISE` 套餐并同步至 Hub 脱敏快照与切号优先级，新增持久化「隐藏 Claude/GPT」配额开关及分池分周期排序（`Gemini 5h`、`Gemini 周`、`Claude/GPT 5h`、`Claude/GPT 周`）。

### 改进
- **配额准确性、防旧快照回写与 403 状态同步：** 透传 `retrieveUserQuotaSummary` 的 403 验证与封禁分类，防止较旧过期快照覆盖较新活跃窗口，剔除后端未授权的 Claude/3P 及 `-disabled` 模型展示，并在能力徽章中将 `Argon` 优先级排在 `Hydrogen` 之前。
- **IDE 凭据同步与多环境切号兼容性：** 补充写入 `authStateWithContextSentinelKey` 与 `cloudcode.userState`，按需同步 `~/.gemini/antigravity/antigravity-oauth-token` 与已有 `app_storage.json` 引导状态，完善 `.config/antigravity` / `AntigravityIDE` 路径发现及 Windows WSL 实例 `/root/.gemini` / `/home/*/.gemini` 凭据同步。
- **OAuth 本地回调服务端加固：** 自动对 `/favicon.ico` 与浏览器空预连接返回 204，避免探测连接误中断正在进行的 Google 授权监听。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.111.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-Setup-0.111.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.111.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.111.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.111.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.111.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.111.0-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.110.0...v0.111.0">v0.110.0...v0.111.0</a></summary>

<!-- github-generated-release-notes -->

</details>

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 新增
- **Antigravity 帳號管理手動蹬額度：** 支援為單個、勾選或全部可用帳號直連上游 `v1internal` 發送極小 Token 請求，優先選取輕量化非思考模型觸發 5h/週重置週期並在完成後自動重新整理最新倒數計時；已處於倒數計時週期的額度池自動略過且不涉及代理轉發。
- **Google AI Plus 分層與細粒度篩選排序：** 支援辨識 `PLUS`（`g1-plus-tier`）與 `ENTERPRISE` 方案並同步至 Hub 脫敏快照與切號優先級，新增持久化「隱藏 Claude/GPT」配額開關及分池分週期排序（`Gemini 5h`、`Gemini 週`、`Claude/GPT 5h`、`Claude/GPT 週`）。

### 改進
- **配額準確性、防舊快照回寫與 403 狀態同步：** 透傳 `retrieveUserQuotaSummary` 的 403 驗證與封禁分類，防止較舊過期快照覆蓋較新活躍視窗，剔除後端未授權的 Claude/3P 及 `-disabled` 模型顯示，並在能力徽章中將 `Argon` 優先級排在 `Hydrogen` 之前。
- **IDE 憑證同步與多環境切號相容性：** 補充寫入 `authStateWithContextSentinelKey` 與 `cloudcode.userState`，按需同步 `~/.gemini/antigravity/antigravity-oauth-token` 與既有 `app_storage.json` 引導狀態，完善 `.config/antigravity` / `AntigravityIDE` 路徑探索及 Windows WSL 執行個體 `/root/.gemini` / `/home/*/.gemini` 憑證同步。
- **OAuth 本地回呼服務端加固：** 自動對 `/favicon.ico` 與瀏覽器空預連線回傳 204，避免探測連線誤中斷正在進行的 Google 授權監聽。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.111.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-Setup-0.111.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.111.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.111.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.111.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가
- **Antigravity 계정 관리 수동 할당량 활성화:** 단일, 선택 또는 전체 사용 가능 계정에 대해 경량 비사고 모델로 `v1internal` 상향 최소 토큰 요청을 직접 보내 5시간/주간 초기화 주기를 활성화하고 완료 후 최신 카운트다운을 자동 갱신하며, 이미 활성화된 풀은 건너뛰어 프록시 트래픽을 변경하지 않습니다.
- **Google AI Plus 등급 및 세분화된 할당량 제어:** Hub 스냅샷과 등급 필터/우선순위 전반에서 `PLUS`(`g1-plus-tier`) 및 `ENTERPRISE` 요금제를 인식하고 영구 **Claude/GPT 숨기기** 토글과 풀·기간별 정렬(`Gemini 5h`, `Gemini 주간`, `Claude/GPT 5h`, `Claude/GPT 주간`)을 추가했습니다.

### 개선
- **할당량 정확도, 오래된 스냅샷 방지 및 403 처리:** `retrieveUserQuotaSummary` 403 인증/차단 상태를 상위로 전파하고, 만료된 과거 스냅샷이 최신 활성 버킷을 덮어쓰지 않도록 보호하며, 미지원 Claude/3P 및 `-disabled` 모델을 제외하고 기능 배지에서 `Argon`을 `Hydrogen`보다 우선 표시합니다.
- **IDE 자격 증명 동기화 및 다중 환경 전환:** `authStateWithContextSentinelKey` 및 `cloudcode.userState`를 함께 주입하고 기존 `~/.gemini/antigravity/antigravity-oauth-token`과 `app_storage.json` 온보딩 파일, `.config/antigravity` / `AntigravityIDE` 경로 탐색 및 실행 중인 Windows WSL 배포판 동기화를 지원합니다.
- **OAuth 로컬 콜백 서버 강화:** `/favicon.ico` 및 빈 브라우저 사전 연결 소켓에 204를 응답해 백그라운드 프로브가 진행 중인 Google OAuth 로그인 수신을 중단하지 않도록 개선했습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.111.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-Setup-0.111.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.111.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.111.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.111.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加
- **Antigravity アカウント管理の手動枠リセット起動：** 単体・選択・全対象アカウントに対し軽量非推論モデルで `v1internal` 上流へ最小トークンリクエストを直接送信し、5時間/週間のリセット周期を起動後に自動更新して最新カウントダウンを表示します。既に有効なプールは自動でスキップされ、プロキシ経路は変更しません。
- **Google AI Plus プラン対応と詳細ソート：** Hub スナップショットおよびプラン絞り込み/優先順位で `PLUS`（`g1-plus-tier`）と `ENTERPRISE` を認識し、永続的な **Claude/GPT を非表示** トグルと枠別ソート（`Gemini 5時間枠`、`Gemini 週間枠`、`Claude/GPT 5時間枠`、`Claude/GPT 週間枠`）を追加しました。

### 改善
- **クォータ精度・古いスナップショット保護・403 伝播：** `retrieveUserQuotaSummary` の 403 認証/停止判定を伝播し、期限切れの古いスナップショットが新しい有効バケットを上書きするのを防止、未契約の Claude/3P や `-disabled` モデルを除外し、機能バッジで `Argon` を `Hydrogen` より優先表示します。
- **IDE 資格情報同期とマルチ環境切替互換：** `authStateWithContextSentinelKey` と `cloudcode.userState` を書き込み、既存の `~/.gemini/antigravity/antigravity-oauth-token` や `app_storage.json` のオンボーディング状態、`.config/antigravity` / `AntigravityIDE` 探索、実行中の Windows WSL ディストリビューション同期に対応しました。
- **OAuth ローカルコールバックサーバーの堅牢化：** `/favicon.ico` や空の事前接続ソケットに 204 を返すことで、背景プローブによる Google OAuth 待機の中断を防ぎます。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.111.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-Setup-0.111.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.111.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.111.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.111.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.111.0/Token-Monitor-0.111.0-x86_64.AppImage)

</details>

</details>
