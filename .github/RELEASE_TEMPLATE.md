# English

## What's changed

<!-- app-update-notes:en:start -->
### Added
- **Antigravity Account Manager** synced with Antigravity-Manager v5.0.6: adds dynamic background model resolution for ban probing, a per-account Check Ban Status action, an opt-in automatic ban-probe setting (disabled by default, with a 7-day cooldown persisted only after conclusive results), and manual OAuth callback URL/code submission fallback when loopback redirect is unavailable.
- **Online conversation reader** synced with CC Switch v4.0.52: discovers Orca per-chat Antigravity slots, standalone Antigravity ACP, and T3 Code isolated ACP roots, unwraps T3 Code ACP prompts into clean user turns plus folded context, captures full Codex `/goal` updates (`thread_goal_updated`), and supports `sqlite_home` / `CODEX_SQLITE_HOME` thread catalogs.
### Improved
- **Antigravity Account Manager** now separates account bans, verification challenges, unsupported regions, and third-party isolation locks, prevents control-plane HTTP 200 responses from clearing confirmed bans, and preserves `last_ban_probed_at` across import and export.
- **Antigravity and Codex conversation parsing** now reads `tool_calls[].args`, classifies typed Antigravity tool outputs, subagent message envelopes, and checkpoints, deduplicates Codex 0.119+ PascalCase `item_completed` tool entries, separates Codex injected and IDE context, and replaces inline media images with text placeholders without exposing base64 payloads.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.118.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-Setup-0.118.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.118.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.118.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.118.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.118.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.118.0-x86_64.AppImage` then run it.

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
- **Antigravity 账号管理：** 同步 Antigravity-Manager v5.0.6：新增动态后台探测模型目录、单账号「检测封禁状态」入口、默认关闭的额度刷新自动封禁探测开关（仅在明确结论后记录 7 天冷却），以及本地回环回调不可用时的手动粘贴 OAuth 回调地址或授权码登录方式。
- **在线会话对话解析：** 同步 CC Switch v4.0.52：支持扫描 Orca 分会话槽位、独立 Antigravity ACP 与 T3 Code 隔离 ACP 目录，自动拆包 T3 Code ACP 提示词与指令上下文，支持读取 Codex 完整 `/goal` 目标更新（`thread_goal_updated`）及 `sqlite_home` / `CODEX_SQLITE_HOME` 线程索引库。
### 改进
- **Antigravity 账号管理：** 细化封禁、验证挑战、地区受限与第三方隔离状态分类，避免控制面 HTTP 200 误清除已确认的封禁锁定，并在导入导出中保留 `last_ban_probed_at` 记录。
- **Antigravity 与 Codex 对话解析：** 补齐 `tool_calls[].args`、类型化工具输出、子代理消息信封与检查点摘要解析，支持 Codex 0.119+ PascalCase `item_completed` 去重、IDE 与注入上下文拆分，并将内联图片与媒体附件统一渲染为文本占位而不泄露 base64 内容。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.118.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-Setup-0.118.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.118.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.118.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.118.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.118.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.118.0-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.117.1...v0.118.0">v0.117.1...v0.118.0</a></summary>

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
- **Antigravity 帳號管理：** 同步 Antigravity-Manager v5.0.6：新增動態背景探測模型目錄、單帳號「檢查封禁狀態」操作、預設關閉的額度重新整理自動封禁探測開關（僅在明確結論後記錄 7 天冷卻），以及本機回環回呼不可用時的手動貼上 OAuth 回呼網址或授權碼登入方式。
- **線上工作階段對話解析：** 同步 CC Switch v4.0.52：支援掃描 Orca 分工作階段槽位、獨立 Antigravity ACP 與 T3 Code 隔離 ACP 目錄，自動拆包 T3 Code ACP 提示詞與指令上下文，支援讀取 Codex 完整 `/goal` 目標更新（`thread_goal_updated`）及 `sqlite_home` / `CODEX_SQLITE_HOME` 執行緒索引庫。
### 改進
- **Antigravity 帳號管理：** 細化封禁、驗證挑戰、地區受限與第三方隔離狀態分類，避免控制面 HTTP 200 誤清除已確認的封禁鎖定，並在匯入匯出中保留 `last_ban_probed_at` 記錄。
- **Antigravity 與 Codex 對話解析：** 補齊 `tool_calls[].args`、類型化工具輸出、子代理訊息信封與檢查點摘要解析，支援 Codex 0.119+ PascalCase `item_completed` 去重、IDE 與注入上下文拆分，並將內嵌圖片與媒體附件統一呈現為文字佔位而不洩露 base64 內容。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.118.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-Setup-0.118.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.118.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.118.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.118.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가
- **Antigravity 계정 관리자:** Antigravity-Manager v5.0.6에 맞춰 차단 상태 프로브용 동적 백그라운드 모델 카탈로그, 계정별 차단 상태 확인 동작, 기본 비활성화된 자동 차단 프로브 옵션(명확한 결과 시에만 7일 쿨다운 저장), 루프백 콜백을 사용할 수 없을 때 OAuth 콜백 URL/코드를 수동 제출하는 폴백을 추가했습니다.
- **온라인 세션 대화 리더:** CC Switch v4.0.52에 맞춰 Orca 채팅별 Antigravity 슬롯, 독립 실행형 Antigravity ACP 및 T3 Code 격리 ACP 경로를 탐색하고, T3 Code ACP 프롬프트를 본문과 접힌 컨텍스트로 분리하며, Codex `/goal` 전체 업데이트(`thread_goal_updated`)와 `sqlite_home` / `CODEX_SQLITE_HOME` 스레드 카탈로그를 지원합니다.
### 개선
- **Antigravity 계정 관리자:** 차단, 인증 챌린지, 미지원 지역 및 서드파티 격리 잠금을 구분하고 제어 평면 HTTP 200 응답으로 확정된 차단이 해제되지 않도록 보호하며 가져오기/내보내기 시 `last_ban_probed_at`을 유지합니다.
- **Antigravity 및 Codex 대화 파싱:** `tool_calls[].args`, 타입별 Antigravity 도구 출력, 서브에이전트 메시지 봉투, 체크포인트 요약을 처리하고, Codex 0.119+ PascalCase `item_completed` 중복 제거, IDE 및 주입 컨텍스트 분리, base64 노출 없는 이미지 자리 표시자 치환을 지원합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.118.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-Setup-0.118.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.118.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.118.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.118.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加
- **Antigravity アカウント管理:** Antigravity-Manager v5.0.6 に同期し、BAN 判定プローブ用の動的バックグラウンドモデル解決、アカウント単位の BAN 状態確認アクション、既定オフの自動 BAN プローブ設定（明確な結果時のみ 7 日間のクールダウンを記録）、およびループバックリダイレクトが使えない環境向けの手動 OAuth コールバック URL・コード入力フォールバックを追加しました。
- **オンライン会話リーダー:** CC Switch v4.0.52 に同期し、Orca のチャット別 Antigravity スロット、スタンドアロン Antigravity ACP、T3 Code 隔離 ACP ルートの検出に対応し、T3 Code ACP プロンプトの分離、Codex `/goal` の完全な目標更新（`thread_goal_updated`）、および `sqlite_home` / `CODEX_SQLITE_HOME` スレッドカタログをサポートします。
### 改善
- **Antigravity アカウント管理:** BAN・認証チャレンジ・非対応地域・サードパーティ隔離ロックを区別し、コントロールプレーンの HTTP 200 応答で確定済み BAN が誤解除されないようにし、インポート・エクスポート間で `last_ban_probed_at` を保持します。
- **Antigravity と Codex の会話解析:** `tool_calls[].args`、型付き Antigravity ツール出力、サブエージェントメッセージ封筒、チェックポイント要約に対応し、Codex 0.119+ の PascalCase `item_completed` 重複排除、IDE・注入コンテキスト分離、および base64 データを露出しない画像プレースホルダー置換を行います。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.118.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-Setup-0.118.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.118.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.118.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.118.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.0/Token-Monitor-0.118.0-x86_64.AppImage)

</details>

</details>
