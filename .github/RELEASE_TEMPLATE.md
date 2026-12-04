# English

## What's changed

<!-- app-update-notes:en:start -->
### Added
- **Antigravity CLI quota:** Read quota from the signed-in Antigravity CLI (`agy usage --json` on CLI 1.5.22+, or print-mode `/usage` on earlier supported versions).
- **Antigravity CLI plan labels:** Open the CLI row's menu in **Settings → AI Tool Limits → Antigravity** and choose **Edit plan label**. Update your Hub or Worker and connected desktops before saving a label to sync account names and order across devices.
- **Devin usage:** Read session logs from the new Devin CLI layout and token usage stored by Devin Desktop agents in their local SQLite session databases.

### Changed
- **Antigravity quota source:** New installs and upgrades default to **CLI only**, pausing quota updates for linked Google accounts until **Auto** or **Linked accounts only** is selected in **Settings → AI Tool Limits → Antigravity → Connection** (Antigravity Account Manager local RPC probing remains unaffected).
- **Antigravity model names:** Track Gemini 4 sessions by model name in Usage and History (bundled `tokscale` 4.24.0, Electron 45.6.0, Koffi 3.4.0).

### Fixed
- **Antigravity Limits:** Empty Weekly bars are hidden when no quota is reported, and the Hub and Cloudflare Worker deduplicate signed-out statuses across synced devices.
- **Antigravity CLI quota:** Waits up to 20 seconds for slow CLI startup and sign-in responses and uses the dedicated `agy usage --json` command on CLI 1.5.22+.
- **WorkBuddy browser sign-in:** Fixed China sign-in browser launches when WorkBuddy CN returns its alternate domain and enabled WeCom login support.
- **Mistral Vibe reasoning tokens:** Reasoning tokens are now included in Vibe usage totals.
- **Mistral Vibe daily history:** Vibe 3.x usage is added to daily History once dated, preventing late updates from shifting usage to another day or double-counting.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.114.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-Setup-0.114.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.114.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.114.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.114.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.114.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.114.0-x86_64.AppImage` then run it.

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
- **Antigravity CLI 额度：** 支持从已登录的 Antigravity CLI 读取额度（CLI 1.5.22+ 使用专用命令 `agy usage --json`，早期受支持版本使用 `/usage`）。
- **Antigravity CLI 套餐名称：** 在 **设置 → AI 工具额度 → Antigravity** 中打开 CLI 行的菜单，选择 **编辑套餐名称**。保存前请先更新 Hub 或 Worker 及所有已连接的桌面端，以在设备间同步账号名称与顺序。
- **Devin 用量：** 支持读取新版 Devin CLI 会话日志，以及 Devin Desktop 代理保存在本地 SQLite 会话数据库中的 Token 用量。

### 变更
- **Antigravity 额度来源：** 首次安装与升级后默认采用 **仅使用 CLI**，已关联的 Google 账号将暂停刷新，直到在 **设置 → AI 工具额度 → Antigravity → 连接方式** 中切换为 **自动** 或 **仅使用已关联账号**（Antigravity 账号管理的本机 RPC 探测不受影响）。
- **Antigravity 模型名称：** 在用量与历史记录中按模型名称区分统计 Gemini 4 会话（同步内置 `tokscale` 4.24.0、Electron 45.6.0 与 Koffi 3.4.0）。

### 修复
- **Antigravity 额度显示：** 未取得额度时不再显示空白的每周额度条，更新 Hub 或 Cloudflare Worker 后多台同步设备重复上报的未登录状态会合并展示。
- **Antigravity CLI 额度超时与命令：** 放宽慢启动 CLI 响应等待上限至 20 秒，并在 CLI 1.5.22+ 使用 `agy usage --json` 专用指令。
- **WorkBuddy 浏览器登录：** 修复 WorkBuddy 中国版返回特定登录域名时无法打开浏览器登录页的问题，并支持企业微信登录。
- **Mistral Vibe 推理 Token：** 推理 Token 现已计入 Mistral Vibe 用量总计。
- **Mistral Vibe 每日历史：** Vibe 3.x 用量会在确认日期后再写入每日历史，防止后续更新将用量移到其他日期或重复计算。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.114.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-Setup-0.114.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.114.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.114.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.114.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.114.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.114.0-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.113.0...v0.114.0">v0.113.0...v0.114.0</a></summary>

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
- **Antigravity CLI 額度：** 支援從已登入的 Antigravity CLI 讀取額度（CLI 1.5.22+ 使用專用命令 `agy usage --json`，早期受支援版本使用 `/usage`）。
- **Antigravity CLI 方案名稱：** 前往「設定 → AI 工具額度 → Antigravity」開啟 CLI 列的選單並選擇「編輯方案名稱」。儲存前請先更新 Hub 或 Worker 及所有連線的桌面裝置，以繼續在裝置間同步帳戶名稱與排序。
- **Devin 用量：** 讀取新版 Devin CLI 工作階段日誌，以及 Devin Desktop 代理程式寫入本機 SQLite 工作階段資料庫的 Token 用量。

### 變更
- **Antigravity 額度來源：** 全新安裝與升級預設為 **只用 CLI**，已連結的 Google 帳戶會暫停更新額度，直到在「設定 → AI 工具額度 → Antigravity → 連線方式」中切換為 **自動** 或 **只用已連結帳戶**（Antigravity 帳號管理的本機 RPC 探測不受影響）。
- **Antigravity 模型名稱：** 在用量與歷史紀錄中改依模型名稱統計 Gemini 4 工作階段（同步更新內建 `tokscale` 4.24.0、Electron 45.6.0 與 Koffi 3.4.0）。

### 修復
- **Antigravity 額度顯示：** 未取得額度時不再顯示空白的每週額度列；更新 Hub 或 Cloudflare Worker 後，多台同步裝置的重複未登入狀態也會合併顯示。
- **Antigravity CLI 額度逾時與命令：** 最多等待 20 秒以因應較慢的 CLI 啟動與登入回應，並在 CLI 1.5.22+ 使用專用的 `agy usage --json` 指令。
- **WorkBuddy 瀏覽器登入：** 修正 WorkBuddy 中國版回傳專屬網域時無法開啟登入頁的問題，並支援企業微信登入。
- **Mistral Vibe 推理 Token：** 現已將推理 Token 計入 Vibe 用量總計。
- **Mistral Vibe 每日歷史：** Vibe 3.x 用量會在日期確認後再寫入每日歷史，避免延遲更新造成跨日移動或重複計算。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.114.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-Setup-0.114.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.114.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.114.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.114.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가
- **Antigravity CLI 할당량:** 로그인된 Antigravity CLI에서 할당량을 읽어옵니다(CLI 1.5.22+에서는 `agy usage --json`, 이전 지원 버전에서는 `/usage` 사용).
- **Antigravity CLI 요금제 이름:** 설정 → AI 도구 할당량 → Antigravity에서 CLI 행 메뉴를 열고 **요금제 이름 편집**을 선택하세요. 기기 간 계정 이름과 표시 순서 동기화를 유지하려면 요금제 이름을 저장하기 전에 Hub 또는 Worker와 연결된 데스크톱 앱을 모두 업데이트하세요.
- **Devin 사용량:** 새로운 Devin CLI 세션 로그와 Devin Desktop 에이전트가 로컬 SQLite 세션 데이터베이스에 기록한 토큰 사용량을 읽어옵니다.

### 변경
- **Antigravity 할당량 출처:** 새로 설치하거나 업그레이드하면 기본값이 **CLI만 사용**으로 설정되며, 설정 → AI 도구 할당량 → Antigravity → 연결 방식에서 **자동** 또는 **연결된 계정만 사용**을 선택할 때까지 연결된 Google 계정 갱신이 일시 중지됩니다(Antigravity 계정 관리자의 로컬 RPC 프로빙은 영향받지 않음).
- **Antigravity 모델 이름:** 사용량과 기록에서 Gemini 4 세션을 모델 이름별로 집계합니다(`tokscale` 4.24.0, Electron 45.6.0, Koffi 3.4.0 포함).

### 수정
- **Antigravity 할당량:** 보고된 할당량이 없으면 빈 주간 막대를 표시하지 않으며, Hub 또는 Cloudflare Worker를 업데이트하면 동기화된 기기의 중복 로그아웃 상태가 통합됩니다.
- **Antigravity CLI 할당량:** 느린 CLI 시작 및 로그인 응답을 최대 20초까지 대기하며, CLI 1.5.22+에서는 전용 `agy usage --json` 명령을 사용합니다.
- **WorkBuddy 브라우저 로그인:** WorkBuddy CN이 대체 도메인을 반환할 때 로그인 창이 열리지 않던 문제를 수정하고 WeCom 로그인을 지원합니다.
- **Mistral Vibe 추론 토큰:** 이제 추론 토큰이 Vibe 사용량 합계에 포함됩니다.
- **Mistral Vibe 일별 기록:** Vibe 3.x 사용량은 날짜가 확인된 뒤 일별 기록에 반영되어, 지연 업데이트로 다른 날로 이동하거나 중복 집계되는 문제를 방지합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.114.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-Setup-0.114.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.114.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.114.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.114.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加
- **Antigravity CLI の使用量上限：** ログイン中の Antigravity CLI から使用量上限を取得します（CLI 1.5.22 以降は `agy usage --json`、従来の対応バージョンでは `/usage` を使用）。
- **Antigravity CLI のプラン名：** 設定 → AIツール制限 → Antigravity で CLI の行のメニューを開き、「プラン名を編集」を選びます。端末間でアカウント名と表示順の同期を続けるには、プラン名を保存する前に Hub または Worker と接続先のデスクトップアプリをすべて更新してください。
- **Devin の使用量：** 新しい Devin CLI のセッションログと、Devin Desktop のエージェントがローカルの SQLite セッションデータベースに保存したトークン使用量を読み取ります。

### 変更
- **Antigravity の使用量上限取得元：** 新規インストールおよびアップグレード後の既定値は「CLI のみ」となり、設定 → AIツール制限 → Antigravity → 接続方式 で「自動」または「連携済みアカウントのみ」を選択するまで連携済み Google アカウントの更新を一時停止します（Antigravity アカウント管理のローカル RPC 取得は引き続き利用可能）。
- **Antigravity のモデル名：** 使用量と履歴で Gemini 4 のセッションをモデル名ごとに集計します（`tokscale` 4.24.0、Electron 45.6.0、Koffi 3.4.0 同梱）。

### 修正
- **Antigravity の使用量上限表示：** 上限が報告されていない場合は空の週間バーを表示せず、Hub または Cloudflare Worker を更新すると同期済み端末の重複した未ログイン状態が統合されます。
- **Antigravity CLI の使用量上限：** 起動やログイン確認が遅い場合は最大 20 秒待機し、CLI 1.5.22 以降では専用コマンド `agy usage --json` を使用します。
- **WorkBuddy のブラウザーログイン：** WorkBuddy CN が独自のドメインを返したときにログイン画面が開かない問題を修正し、WeCom ログインに対応しました。
- **Mistral Vibe の推論トークン：** 推論トークンを使用量の合計に含めます。
- **Mistral Vibe の日別履歴：** Vibe 3.x の使用量は日付が確定してから日別履歴に反映し、後から記録が追加された際に別の日に移ったり二重に計上されたりする問題を防ぎます。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.114.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-Setup-0.114.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.114.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.114.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.114.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.114.0/Token-Monitor-0.114.0-x86_64.AppImage)

</details>

</details>
