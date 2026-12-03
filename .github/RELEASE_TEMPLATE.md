# English

## What's changed

<!-- app-update-notes:en:start -->
### Added
- **Built-in WeChat ClawBot runtime:** Embeds direct Tencent iLink long-polling, active notifications, and automatic QR pairing (`builtin-weixin`) so Desktop and Node Hub work with WeChat out of the box — no external `openclaw` CLI or Gateway required.
- **Two-way WeChat commands and keywords:** Supports instant slash commands (`/help`, `/usage`, `/today`, `/month`, `/projects`, `/models`, `/tools`, `/limits`, `/sessions`, `/rate`, `/subscriptions`, `/devices`, `/status`, `/report`, `/reset`) and natural-language keyword lookups even when no AI API key is configured.
- **Built-in AI conversational Q&A:** Runs a 9-tool read-only Q&A loop over WeChat using either OpenAI-compatible or Anthropic Messages APIs, inheriting Third-Party AI Report Analysis by default or allowing a dedicated custom model and isolated API key override.
- **Runtime diagnostics and reconnect controls:** Adds live built-in ClawBot connection status and a one-click Reconnect action across Desktop `local`, `host`, and connected `client` modes via `/api/integrations/openclaw/runtime` and `/api/integrations/openclaw/runtime/restart`.

### Improved
- **Single-poller handoff and CLI compatibility:** Automatically pauses local polling when switching into Desktop `host` mode and shares `~/.openclaw/openclaw-weixin/` state files so switching to or from an external OpenClaw Gateway works without re-scanning QR codes.
- **OpenClaw Settings experience:** Adapts cleanly to `builtin-weixin` mode across all 7 UI languages, collapsing external Gateway fields while surfacing clear connection status and QR guidance.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.110.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-Setup-0.110.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.110.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.110.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.110.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.110.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.110.0-x86_64.AppImage` then run it.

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
- **内置微信 ClawBot 运行时：** 原生集成腾讯 iLink 长轮询、主动通知推送与扫码自动配置（`builtin-weixin`），无需安装外部 `openclaw` CLI 或独立 Gateway 即可开箱即用。
- **微信双向快捷指令与关键词直查：** 支持 `/help`、`/usage`、`/today`、`/month`、`/projects`、`/models`、`/tools`、`/limits`、`/sessions`、`/rate`、`/subscriptions`、`/devices`、`/status`、`/report`、`/reset` 等斜杠指令，以及未配置 AI 模型时仍可用的中英文关键词直查。
- **内置 AI 工具调用智能问答：** 支持基于 OpenAI 兼容协议或 Anthropic Messages 协议的 9 工具只读实时问答，默认沿用第三方 AI 报告分析配置，也支持独立指定自定义模型与隔离存储的 API Key。
- **内置运行时诊断与重连控制：** 在桌面端 `local`、`host` 及已连接的 `client` 模式设置中展示实时连接状态与一键重连按钮，并提供 `/api/integrations/openclaw/runtime` 与 `/api/integrations/openclaw/runtime/restart` 接口。

### 改进
- **单轮询无感切换与外置 CLI 兼容：** 在桌面端 `local` 与 `host` 模式切换时自动安全交接微信长轮询避免抢占更新，并完全兼容 `~/.openclaw/openclaw-weixin/` 磁盘状态，与外置 OpenClaw Gateway 互切无需重复扫码。
- **OpenClaw 设置面板体验：** 在 `builtin-weixin` 模式下自动收纳外置 Gateway 表单项，并在全部 7 种界面语言中提供清晰的内置状态与扫码引导文案。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.110.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-Setup-0.110.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.110.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.110.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.110.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.110.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.110.0-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.109.1...v0.110.0">v0.109.1...v0.110.0</a></summary>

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
- **內建微信 ClawBot 執行階段：** 原生整合騰訊 iLink 長輪詢、主動通知推播與掃碼自動設定（`builtin-weixin`），無需安裝外部 `openclaw` CLI 或獨立 Gateway 即可開箱即用。
- **微信雙向快捷指令與關鍵詞直查：** 支援 `/help`、`/usage`、`/today`、`/month`、`/projects`、`/models`、`/tools`、`/limits`、`/sessions`、`/rate`、`/subscriptions`、`/devices`、`/status`、`/report`、`/reset` 等斜線指令，以及未設定 AI 模型時仍可用的中英文關鍵詞直查。
- **內建 AI 工具呼叫智慧問答：** 支援基於 OpenAI 相容協定或 Anthropic Messages 協定的 9 工具唯讀即時問答，預設沿用第三方 AI 報告分析設定，也支援獨立指定自訂模型與隔離儲存的 API Key。
- **內建執行階段診斷與重新連線控制：** 在桌面端 `local`、`host` 及已連線的 `client` 模式設定中顯示即時連線狀態與一鍵重新連線按鈕，並提供 `/api/integrations/openclaw/runtime` 與 `/api/integrations/openclaw/runtime/restart` 介面。

### 改進
- **單一輪詢無縫交接與外置 CLI 相容：** 在桌面端 `local` 與 `host` 模式切換時自動安全交接微信長輪詢避免搶佔更新，並完全相容 `~/.openclaw/openclaw-weixin/` 磁碟狀態，與外置 OpenClaw Gateway 互切無需重複掃碼。
- **OpenClaw 設定面板體驗：** 在 `builtin-weixin` 模式下自動收納外置 Gateway 表單項目，並在全部 7 種介面語言中提供清晰的內建狀態與掃碼引導文案。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.110.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-Setup-0.110.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.110.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.110.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.110.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가
- **내장 위챗 ClawBot 런타임:** 텐센트 iLink 롱폴링, 능동 알림 전송, 자동 QR 페어링(`builtin-weixin`)을 내장하여 외부 `openclaw` CLI나 별도 Gateway 없이 바로 위챗 연동을 사용할 수 있습니다.
- **양방향 위챗 슬래시 명령어 및 키워드 조회:** AI API 키가 없어도 `/help`, `/usage`, `/today`, `/month`, `/projects`, `/models`, `/tools`, `/limits`, `/sessions`, `/rate`, `/subscriptions`, `/devices`, `/status`, `/report`, `/reset` 명령과 자연어 키워드 조회를 바로 응답합니다.
- **내장 AI 대화형 Q&A:** OpenAI 호환 및 Anthropic Messages API 기반 9개 읽기 전용 도구 루프를 실행하며, 기본으로 서드파티 AI 보고서 분석 모델을 상속하거나 전용 모델 및 분리된 API 키를 재정의할 수 있습니다.
- **런타임 진단 및 재연결 제어:** 데스크톱 `local`, `host`, 연결된 `client` 모드 설정에서 실시간 연결 상태와 원클릭 다시 연결 버튼을 제공하며 `/api/integrations/openclaw/runtime` 및 `/api/integrations/openclaw/runtime/restart` 엔드포인트를 추가했습니다.

### 개선
- **단일 폴러 전환 및 외부 CLI 호환성:** 데스크톱 `local`에서 `host` 모드로 전환할 때 로컬 폴링을 자동으로 안전하게 중지하며 `~/.openclaw/openclaw-weixin/` 상태 파일과 호환되어 QR 재스캔 없이 외부 Gateway와 오갈 수 있습니다.
- **OpenClaw 설정 화면:** 7개 UI 언어 모두에서 `builtin-weixin` 모드에 맞춰 외부 Gateway 입력란을 접고 내장 상태와 QR 안내 문구를 명확히 표시합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.110.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-Setup-0.110.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.110.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.110.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.110.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加
- **内蔵 WeChat ClawBot ランタイム:** Tencent iLink のロングポーリング、プッシュ通知、自動 QR ペアリング（`builtin-weixin`）を内蔵し、外部の `openclaw` CLI や Gateway なしでそのまま WeChat と連携できます。
- **双方向 WeChat コマンド・キーワード応答:** AI API キーが未設定でも、`/help`、`/usage`、`/today`、`/month`、`/projects`、`/models`、`/tools`、`/limits`、`/sessions`、`/rate`、`/subscriptions`、`/devices`、`/status`、`/report`、`/reset` や自然言語キーワードによる即時照会に対応します。
- **内蔵 AI 対話型 Q&A:** OpenAI 互換または Anthropic Messages API を用いた 9 種類の読み取り専用ツール呼び出しに対応し、既定でサードパーティ AI レポート分析モデルを継承しつつ、専用モデルと独立保存された API キーで上書きできます。
- **ランタイム診断と再接続操作:** デスクトップの `local`・`host`・接続済み `client` モード設定でリアルタイム接続状態とワンクリック再接続ボタンを表示し、`/api/integrations/openclaw/runtime` と `/api/integrations/openclaw/runtime/restart` エンドポイントを追加しました。

### 改善
- **単一ポーラー引き継ぎと外部 CLI 互換性:** デスクトップの `local` から `host` モードへ切り替える際にローカルポーリングを自動で安全停止し、`~/.openclaw/openclaw-weixin/` 状態ファイルを共有するため、QR 再スキャンなしで外部 OpenClaw Gateway と切り替えられます。
- **OpenClaw 設定画面:** 全 7 言語の UI で `builtin-weixin` モード時に外部 Gateway 入力欄を折りたたみ、内蔵ランタイムの状態と QR 案内を分かりやすく表示します。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.110.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-Setup-0.110.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.110.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.110.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.110.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.110.0/Token-Monitor-0.110.0-x86_64.AppImage)

</details>

</details>
