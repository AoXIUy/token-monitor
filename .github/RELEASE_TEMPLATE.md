# English

## What's changed

<!-- app-update-notes:en:start -->
### Added
- **AGY CLI discovery and custom path override in Antigravity Account Manager:** Auto-detects the official Antigravity CLI (`agy`) across Windows, macOS, and Linux (running process, PATH, and standard install locations), adds an optional **AGY CLI path** setting (`customExecutablePaths.cli`) in refresh preferences, and reports actionable notifications when `agy` is unavailable.

### Changed
- **Official AGY CLI quota-cycle activation ("quota kick"):** Migrates Antigravity Account Manager manual quota kick from direct `v1internal` HTTP calls to executing the unmodified official `agy -p --output-format json` CLI, using isolated per-account profiles (`useG1Credits: false`, strict tool permissions, Linux D-Bus/XDG isolation), lossless OS keyring snapshot/restore on macOS and Windows, and automatic retired-model fallback across lightweight candidates.

### Fixed
- **Warmup concurrency locks, cross-platform staging, and UI busy state synchronization:** Acquires the warmup lock before async CLI resolution to block overlapping warmups, manual switches, and auto-switches during startup, fixes POSIX/Windows path separator handling and Windows `.cmd` quoting, preserves newly flagged `forbiddenModels` across post-warmup quota refreshes, and synchronizes busy button states across the toolbar and account cards.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.113.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-Setup-0.113.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.113.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.113.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.113.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.113.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.113.0-x86_64.AppImage` then run it.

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
- **官方 AGY CLI 自动发现与路径自定义：** 支持在 Windows、macOS 与 Linux 下自动发现官方 Antigravity CLI（`agy` 运行进程、PATH 与标准安装目录），在刷新设置中新增可选 **AGY CLI 路径**（`customExecutablePaths.cli`），并在未检测到 CLI 时给出明确提示。

### 变更
- **通过官方 AGY CLI 触发手动蹬额度：** 将 Antigravity 账号管理的手动蹬额度从直连 `v1internal` HTTP 接口迁移为调用未修改的官方 `agy -p --output-format json` CLI，为每个账号创建隔离临时配置目录（禁用 G1 信用点消耗、严格工具权限、Linux D-Bus/XDG 隔离），在 macOS 与 Windows 上无损备份与恢复系统钥匙串，并支持下线或受限模型自动回退轻量候选。

### 修复
- **蹬额度并发互斥、跨平台隔离与界面状态同步：** 在异步解析 CLI 路径前即锁定任务以阻断并发蹬额度、手动切号与自动切号冲突，修复跨平台路径分隔符、`env` 大小写去重及 Windows `.cmd` 转义问题，在完成后的刷新中保留新标记的 `forbiddenModels`，并同步工具栏与账号卡片的忙碌禁用状态。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.113.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-Setup-0.113.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.113.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.113.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.113.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.113.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.113.0-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.112.0...v0.113.0">v0.112.0...v0.113.0</a></summary>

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
- **官方 AGY CLI 自動偵測與自訂路徑：** 支援於 Windows、macOS 與 Linux 自動搜尋官方 Antigravity CLI（`agy` 執行中程序、PATH 與標準安裝路徑），在重新整理設定新增選填 **AGY CLI 路徑**（`customExecutablePaths.cli`），並於找不到 CLI 時顯示明確通知。

### 變更
- **改由官方 AGY CLI 觸發手動蹬額度：** 將 Antigravity 帳號管理的手動蹬額度從直連 `v1internal` HTTP 請求遷移為呼叫未修改的官方 `agy -p --output-format json` CLI，為每個帳號建立隔離設定檔（關閉 G1 點數消耗、嚴格工具權限、Linux D-Bus/XDG 隔離），在 macOS 與 Windows 無損備份還原系統鑰匙圈，並自動回退至其他輕量可用模型。

### 修復
- **蹬額度並行鎖定、跨平台隔離與介面狀態同步：** 於非同步解析 CLI 路徑前即取得互斥鎖以阻擋重疊蹬額度、手動切換與自動切換衝突，修正跨平台路徑分隔符、環境變數大小寫重複及 Windows `.cmd` 引號跳脫，在完成後重新整理時保留新標記的 `forbiddenModels`，並同步工具列與卡片按鈕忙碌狀態。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.113.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-Setup-0.113.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.113.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.113.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.113.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가
- **Antigravity 계정 관리 AGY CLI 자동 탐색 및 경로 지정:** Windows, macOS, Linux에서 공식 Antigravity CLI(`agy` 실행 프로세스, PATH 및 기본 설치 경로)를 자동 탐색하고, 새로고침 설정에 선택 항목 **AGY CLI 경로**(`customExecutablePaths.cli`)와 미설치 안내 알림을 추가합니다.

### 변경
- **공식 AGY CLI 기반 할당량 초기화 주기 활성화:** 수동 할당량 초기화 활성화를 직접 `v1internal` HTTP 호출에서 수정되지 않은 공식 `agy -p --output-format json` CLI 실행으로 전환하여 계정별 격리 프로필(`useG1Credits: false`, 엄격한 도구 권한, Linux D-Bus/XDG 격리), macOS/Windows 키체인 무손실 백업 및 복원, 종료된 모델 자동 폴백을 지원합니다.

### 수정
- **활성화 동시성 잠금, 크로스 플랫폼 격리 및 UI 상태 동기화:** 비동기 CLI 경로 조회 전부터 상호 배제 잠금을 적용해 중복 실행 및 수동·자동 계정 전환 충돌을 방지하고, POSIX/Windows 경로 구분자와 Windows `.cmd` 이스케이프를 수정했으며, 후속 할당량 갱신 시 `forbiddenModels`를 유지하고 툴바·카드 버튼 상태를 동기화합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.113.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-Setup-0.113.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.113.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.113.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.113.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加
- **AGY CLI 自動検出と任意パス設定の追加：** Windows、macOS、Linux で公式 Antigravity CLI（実行中の `agy` プロセス、PATH、標準インストール先）を自動検出し、更新設定に任意の **AGY CLI パス**（`customExecutablePaths.cli`）および未検出時の案内通知を追加しました。

### 変更
- **公式 AGY CLI によるクォータリセット周期の起動：** Antigravity アカウント管理の手動ウォームアップを直接 `v1internal` HTTP 呼び出しから未改変の公式 `agy -p --output-format json` CLI 実行へ移行し、アカウント別隔離プロファイル（`useG1Credits: false`、厳格なツール権限、Linux D-Bus/XDG 隔離）、macOS/Windows キーチェーンの可逆退避・復元、廃止モデル時の自動フォールバックに対応しました。

### 修正
- **ウォームアップ排他ロック、クロスプラットフォーム隔離、UI 状態同期：** 非同期の CLI パス解決前から排他ロックを取得して重複実行や手動／自動アカウント切替の競合を防止し、POSIX/Windows パス区切りや Windows `.cmd` クォートを修正するとともに、更新後の再取得で `forbiddenModels` を保持しツールバーとカードのビジー表示を同期しました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.113.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-Setup-0.113.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.113.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.113.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.113.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.113.0/Token-Monitor-0.113.0-x86_64.AppImage)

</details>

</details>
