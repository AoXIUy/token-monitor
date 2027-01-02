# English

## What's changed

<!-- app-update-notes:en:start -->
### Added

- **Antigravity Account Manager** now supports the built-in `antigravity_unified` personal OAuth channel (`2.40+`) alongside legacy credentials, with dual-channel token storage, serialized per-account refresh gating, channel badges, and one-click upgrade prompts for legacy accounts.
- Classic **Antigravity 2.40+** switches now activate and verify `gemini:antigravity-unified` credentials and `~/.gemini/antigravity-unified-session` automatically across macOS, Windows, and Linux, while desktop switch snapshots also back up `storage.serviceMachineId` and clean up newly created unified entries on rollback.
- **Auto-switch** now detects active `agy` CLI sessions on the host and inside running WSL distributions, failing closed when WSL probing is unavailable so background switches never interrupt live CLI sessions.

### Improved

- **Credential isolation** now separates Hub Desktop, shared IDE, `agy` CLI, and ACP IDE Plugin files, aligns ACP writes (`acp_token.json` and `settings.json`) with read-back verification, flushes fallback credentials before hot-switch restarts, and runs bounded Windows WSL sync before relaunching the desktop app.
- **Unified Keyring** writes now use plain UTF-8 JSON on Windows and Linux (keeping `go-keyring-base64:` on macOS via `security -i` stdin without exposing secrets in process arguments) and send `X-Aicode-Account-Track: consumer` for personal `antigravity_unified` quota and ban probes.
- **OAuth token exchange and refresh** now add transient retry handling and `invalid_grant` confirmation while keeping bound authorizations pinned to their issuing OAuth client.

### Fixed

- On **Linux**, locked GNOME Keyring sessions where `secret-tool lookup` exits silently with code 1 are now detected over D-Bus and fail closed instead of being misclassified as missing credentials.
- Cold executable discovery on **Linux** now finds official `.deb` Antigravity installs at `/opt/Antigravity/antigravity-app` and `agy` CLI binaries under `~/.gemini/bin/agy`.
<!-- app-update-notes:en:end -->

## Download

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.zip)
- **Windows Installer** — [Token-Monitor-Setup-0.130.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-Setup-0.130.1.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.130.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.130.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.130.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.130.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.130.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.AppImage)

The arm64 macOS app was cross-built on an Intel Mac. Its architecture and signature were checked without running it on Apple Silicon. It uses an ad-hoc signature and has no Apple notarization. macOS may block first launch. Open the DMG and drag Token Monitor to Applications. Use View release for manual updates. This build omits the WidgetKit extension.

Windows builds are unsigned and may show an unknown publisher warning. Check downloads against [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/SHA256SUMS).

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 新增

- **Antigravity 账户管理**新增内置 `antigravity_unified` 个人 OAuth 通道（`2.40+`），支持与旧版授权并存的双通道令牌存储、按账号串行刷新闸门、卡片通道徽章以及旧版账号的一键升级授权提示。
- **Antigravity Classic 2.40+** 切号现已在 macOS、Windows 和 Linux 自动激活并校验 `gemini:antigravity-unified` 密钥环项与 `~/.gemini/antigravity-unified-session` 标记，同时桌面快照也纳入 `storage.serviceMachineId` 并在回滚时精准清理新建的统一会话项。
- **自动切号**新增宿主机与运行中 WSL 发行版内的活跃 `agy` CLI 会话检测，当 WSL 探测不可用时严格 fail-closed 跳过，避免后台切号打断正在使用的 CLI 会话。

### 改进

- **凭据隔离与同步**进一步拆分 Hub Desktop、IDE 共享、`agy` CLI 与 ACP IDE Plugin 写入范围，对齐 ACP 的 `acp_token.json` 与 `settings.json` 格式并补充回读校验，热切号前确认回退凭据落盘，Windows 桌面端在重启前执行有界 WSL 同步。
- **Unified Keyring** 在 Windows 与 Linux 上统一写入纯 UTF-8 JSON（仅在 macOS 通过 `security -i` stdin 保留 `go-keyring-base64:`，避免进程参数泄露密钥），并为个人 `antigravity_unified` 配额与封禁探针携带 `X-Aicode-Account-Track: consumer`。
- **OAuth 换取与刷新**新增瞬态重试和 `invalid_grant` 二次复核，同时将已绑定授权严格固定在原签发 OAuth 客户端，避免跨客户端误试。

### 修复

- 修复 **Linux** 下 GNOME Keyring 处于锁定状态（`secret-tool lookup` 静默返回退出码 1）时被误判为凭据缺失的问题，现通过 D-Bus 识别锁定状态并 fail-closed 保护。
- 修复 **Linux** 冷启动可执行文件发现路径，现已支持官方 `.deb` 安装的 `/opt/Antigravity/antigravity-app` 与 `~/.gemini/bin/agy`。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.zip)
- **Windows 安装版** — [Token-Monitor-Setup-0.130.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-Setup-0.130.1.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.130.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.130.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.130.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.130.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.130.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包为 arm64，已校验架构和签名，尚未在 Apple Silicon 上运行验收。应用使用 ad-hoc 签名，未经 Apple 公证，首次打开可能受系统限制。打开 DMG，将应用拖入“应用程序”。后续通过“查看 release”手动更新。本版不含 WidgetKit 扩展。

Windows 版未签名，系统可能提示发布者未知。请对照 [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/SHA256SUMS) 核对下载文件。

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 新增

- **Antigravity 帳戶管理**新增內建 `antigravity_unified` 個人 OAuth 通道（`2.40+`），支援與舊版授權並存的雙通道權杖儲存、依帳號序列化的重新整理閘門、卡片通道徽章與舊版帳號一鍵升級授權提示。
- **Antigravity Classic 2.40+** 切換帳號現已在 macOS、Windows 與 Linux 自動啟用並驗證 `gemini:antigravity-unified` 金鑰圈項目與 `~/.gemini/antigravity-unified-session` 標記，桌面快照同時備份 `storage.serviceMachineId` 並在回滾時清除新建的統一工作階段項目。
- **自動切換帳號**新增主機與執行中 WSL 發行版內的活躍 `agy` CLI 工作階段偵測，當 WSL 探測不可用時嚴格 fail-closed 跳過，避免背景切換中斷使用中的 CLI 工作階段。

### 改進

- **憑證隔離與同步**進一步區分 Hub Desktop、IDE 共用、`agy` CLI 與 ACP IDE Plugin 寫入範圍，對齊 ACP 的 `acp_token.json` 與 `settings.json` 格式並補齊回讀驗證，熱切換前確認回退憑證寫入磁碟，Windows 桌面端於重新啟動前執行有界 WSL 同步。
- **Unified Keyring** 在 Windows 與 Linux 上統一寫入純 UTF-8 JSON（僅在 macOS 透過 `security -i` stdin 保留 `go-keyring-base64:`，避免程序引數洩露金鑰），並為個人 `antigravity_unified` 額度與封禁探針帶上 `X-Aicode-Account-Track: consumer`。
- **OAuth 交換與重新整理**新增暫時性重試與 `invalid_grant` 二次確認，並將已綁定授權固定在原簽發 OAuth 用戶端，避免跨用戶端誤試。

### 修復

- 修復 **Linux** 下 GNOME Keyring 處於鎖定狀態（`secret-tool lookup` 靜默回傳結束碼 1）時被誤判為缺少憑證的問題，現透過 D-Bus 辨識鎖定狀態並 fail-closed 保護。
- 修復 **Linux** 冷啟動可執行檔偵測路徑，現已支援官方 `.deb` 安裝的 `/opt/Antigravity/antigravity-app` 與 `~/.gemini/bin/agy`。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.zip)
- **Windows 安裝版** — [Token-Monitor-Setup-0.130.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-Setup-0.130.1.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.130.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.130.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.130.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.130.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.130.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包為 arm64，已檢查架構和簽章，尚未在 Apple Silicon 上執行驗收。應用程式使用 ad-hoc 簽章，未經 Apple 公證，首次開啟時可能受到系統限制。請手動更新。本版不含 WidgetKit 延伸功能。

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가

- **Antigravity 계정 관리자**에 기본 `antigravity_unified` 개인 OAuth 채널(`2.40+`)을 추가해 기존 자격 증명과 함께 듀얼 채널 토큰 저장, 계정별 직렬 갱신 게이팅, 채널 배지, 구버전 계정 업그레이드 안내를 지원합니다.
- **Antigravity Classic 2.40+** 계정 전환 시 macOS, Windows, Linux에서 `gemini:antigravity-unified` 키링 항목과 `~/.gemini/antigravity-unified-session` 마커를 자동으로 활성화하고 검증하며, 데스크톱 스냅샷이 `storage.serviceMachineId`를 함께 백업하고 롤백 시 새로 만든 통합 항목을 정리합니다.
- **자동 전환**이 호스트와 실행 중인 WSL 배포판의 활성 `agy` CLI 세션을 감지하며, WSL 확인이 불가능할 때는 안전하게 건너뛰어 진행 중인 CLI 세션을 방해하지 않습니다.

### 개선

- **자격 증명 격리 및 동기화**를 Hub Desktop, 공용 IDE, `agy` CLI, ACP IDE 플러그인별로 엄격히 분리하고 ACP 파일(`acp_token.json`, `settings.json`) 형식과 읽기 검증을 맞췄으며, 핫 스위치 전 파일 플러시 확인과 Windows 데스크톱 재실행 전 제한 시간 WSL 동기화를 적용했습니다.
- **Unified Keyring** 기록 시 Windows와 Linux에서는 순수 UTF-8 JSON을 사용하고 macOS에서는 프로세스 인자에 비밀을 노출하지 않는 `security -i` stdin으로 `go-keyring-base64:`를 유지하며, 개인 `antigravity_unified` 할당량 및 차단 확인 요청에 `X-Aicode-Account-Track: consumer` 헤더를 포함합니다.
- **OAuth 토큰 교환 및 갱신**에 일시적 오류 재시도와 `invalid_grant` 재확인을 추가하고 바인딩된 인증이 원래 OAuth 클라이언트를 벗어나지 않도록 고정했습니다.

### 수정

- **Linux**에서 GNOME Keyring이 잠겨 있어 `secret-tool lookup`이 출력 없이 종료 코드 1을 반환할 때 누락으로 오인하던 문제를 수정해 D-Bus로 잠금 상태를 감지하고 안전하게 중단하도록 했습니다.
- **Linux** 콜드 실행 파일 탐색에서 공식 `.deb` 설치 경로인 `/opt/Antigravity/antigravity-app`과 `~/.gemini/bin/agy`를 인식하도록 수정했습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.zip)
- **Windows 설치 버전** — [Token-Monitor-Setup-0.130.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-Setup-0.130.1.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.130.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.130.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.130.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.130.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.130.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.AppImage)

Intel Mac에서 arm64용으로 빌드하여 아키텍처와 서명을 확인했습니다. Apple Silicon 실행 테스트는 진행하지 않았습니다. Mac 앱은 임시 서명되었으며 Apple 공증을 받지 않아 첫 실행이 차단될 수 있습니다. 수동으로 업데이트해 주세요. WidgetKit 확장은 포함되지 않습니다.

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加

- **Antigravity アカウント管理**に組み込みの `antigravity_unified` 個人向け OAuth チャネル（`2.40+`）を追加し、従来チャネルと併用できるデュアルチャネル保存、アカウント単位の直列リフレッシュ制御、チャネルバッジ、旧アカウント向けアップグレード案内に対応しました。
- **Antigravity Classic 2.40+** のアカウント切替で macOS・Windows・Linux すべてにおいて `gemini:antigravity-unified` キーリング項目と `~/.gemini/antigravity-unified-session` マーカーを自動有効化・検証するようになり、デスクトップスナップショットも `storage.serviceMachineId` を退避しロールバック時に新規作成した統合項目を削除します。
- **自動切替**がホストおよび実行中の WSL ディストリビューション内のアクティブな `agy` CLI セッションを検知し、WSL 確認が利用できない場合はフェイルクローズでスキップして作業中の CLI を中断しないようにしました。

### 改善

- **認証情報の分離と同期**で Hub Desktop・共有 IDE・`agy` CLI・ACP IDE プラグインの書き込み先を厳密に分離し、ACP の `acp_token.json` と `settings.json` 形式および読み戻し検証を揃え、ホット切替前のディスク反映確認と Windows デスクトップ再起動前の時間制限付き WSL 同期を追加しました。
- **Unified Keyring** の書き込みを Windows と Linux ではプレーン UTF-8 JSON に統一し（macOS ではプロセス引数へ機密を出さない `security -i` 標準入力で `go-keyring-base64:` を維持）、個人 `antigravity_unified` のクォータおよび利用制限確認で `X-Aicode-Account-Track: consumer` を送信するようにしました。
- **OAuth トークン交換と更新**に一時エラーのリトライと `invalid_grant` 再確認を追加し、紐付け済み認可が元の OAuth クライアント以外にフォールバックしないようにしました。

### 修正

- **Linux** で GNOME Keyring がロックされ `secret-tool lookup` が出力なしで終了コード 1 を返す場合に認証情報未登録と誤認していた問題を修正し、D-Bus でロック状態を検知して安全に中断するようにしました。
- **Linux** のコールド実行ファイル探索で公式 `.deb` の `/opt/Antigravity/antigravity-app` と `~/.gemini/bin/agy` を検出できるようにしました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.zip)
- **Windows インストーラー** — [Token-Monitor-Setup-0.130.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-Setup-0.130.1.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.130.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.130.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.130.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.130.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.130.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.130.1/Token-Monitor-0.130.1-arm64.AppImage)

Intel Mac で arm64 向けにビルドし、アーキテクチャと署名を確認しました。Apple Silicon での動作は未確認です。Mac 版はアドホック署名で、Apple の公証を受けていないため、初回起動が制限される場合があります。更新は手動で行ってください。WidgetKit 拡張は含まれません。

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.129.0...v0.130.1">v0.129.0...v0.130.1</a></summary>

<!-- github-generated-release-notes -->

</details>
