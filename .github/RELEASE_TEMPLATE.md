# English

## What's changed

<!-- app-update-notes:en:start -->
### Fixed

- **Antigravity Classic desktop account switching:** Captures the active Antigravity desktop instance's executable and `--user-data-dir`, backs up `state.vscdb`, platform keyring entries, and CLI credential files before switching, coordinates clean multi-process restarts, and writes desktop SQLite and credential stores transactionally.
- **Post-switch desktop identity verification:** Probes the restarted Antigravity client's live account identity instead of treating raw writes as success, keeping the active-account badge accurate and pausing auto-switching whenever verification is mismatched or inconclusive.
- **Reverify and one-click restore recovery:** Persists the latest desktop switch diagnostic and pre-switch backup across restarts, adding **Reverify** and **Restore previous account** controls in the Antigravity Account Manager so failed or incomplete switches can be safely verified or rolled back.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.121.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-Setup-0.121.2.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.121.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.121.2-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.2-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.121.2-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.121.2-x86_64.AppImage` then run it.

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

- **Antigravity Classic 桌面端账号切换：** 在切换前自动捕获当前运行实例的可执行路径与 `--user-data-dir`，备份 `state.vscdb`、系统钥匙串及 CLI 凭据文件，按真实进程树安全关闭并重启桌面端，以事务方式同步写入桌面 SQLite 与凭据存储。
- **切换后桌面端身份核验：** 重启后通过探测桌面端真实登录身份确认目标账号生效，不再将底层写盘直接视为成功；出现账号不一致或待确认状态时保持活动账号标记准确，并自动暂停自动切换以防继续误切。
- **重新验证与一键恢复保护：** 跨重启保留最近一次切换诊断与切换前快照，并在 Antigravity 账号管理器界面提供 **重新验证** 与 **恢复原账号** 操作，便于在异常场景下安全复检或回滚。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.121.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-Setup-0.121.2.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.121.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.121.2-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.2-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.121.2-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.121.2-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 修復

- **Antigravity Classic 桌面端帳號切換：** 在切換前自動擷取執行中實例的執行檔路徑與 `--user-data-dir`，備份 `state.vscdb`、系統鑰匙圈與 CLI 憑證檔案，依真實行程樹安全關閉並重啟桌面端，以交易方式同步寫入桌面 SQLite 與憑證存放區。
- **切換後桌面端身分驗證：** 重啟後透過偵測桌面端實際登入身分確認目標帳號已生效，不再將底層寫入直接視為成功；當驗證不一致或無法確認時保持目前帳號標記正確，並自動暫停自動切換。
- **重新驗證與一鍵還原保護：** 跨重啟保存最近一次切換診斷與切換前備份，並在 Antigravity 帳號管理器介面提供 **重新驗證** 與 **還原原帳號** 操作，方便在異常時安全複檢或回滾。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.121.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-Setup-0.121.2.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.121.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.121.2-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.2-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 수정

- **Antigravity Classic 데스크톱 계정 전환:** 전환 전에 실행 중인 데스크톱 인스턴스의 실행 파일 경로와 `--user-data-dir`을 캡처하고 `state.vscdb`, 시스템 키링 항목, CLI 자격 증명 파일을 백업하며, 다중 프로세스를 안전하게 재시작하고 SQLite 및 자격 증명 저장소를 트랜잭션 방식으로 기록합니다.
- **전환 후 데스크톱 신원 검증:** 단순 쓰기 결과를 성공으로 간주하지 않고 재시작된 Antigravity 클라이언트의 실제 로그인 계정을 확인하여 활성 계정 표시를 정확하게 유지하고, 불일치하거나 확인되지 않은 상태에서는 자동 전환을 일시 중지합니다.
- **재검증 및 원클릭 복원 보호:** 재시작 이후에도 최근 전환 진단과 전환 전 백업을 보존하며, Antigravity 계정 관리자에서 **다시 확인** 및 **이전 계정 복원** 작업을 제공해 실패하거나 미완료된 전환을 안전하게 검증하거나 되돌릴 수 있습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.121.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-Setup-0.121.2.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.121.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.121.2-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.2-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 修正

- **Antigravity Classic デスクトップのアカウント切り替え:** 切り替え前に起動中インスタンスの実行ファイルパスと `--user-data-dir` を取得し、`state.vscdb`、システムキーリング、CLI 認証情報ファイルをバックアップした上で、マルチプロセスを安全に再起動し SQLite と認証情報ストアをトランザクションとして書き込みます。
- **切り替え後のデスクトップ本人確認:** 書き込み結果だけで成功扱いせず、再起動した Antigravity クライアントの実際のログインアカウントを検証してアクティブ表示を正確に保ち、不一致または未確認時は自動切り替えを一時停止します。
- **再確認とワンクリック復元:** 再起動後も直近の切り替え診断と切り替え前バックアップを保持し、Antigravity アカウントマネージャーに **再確認** と **元のアカウントを復元** 操作を追加して、失敗や未完了の切り替えを安全に確認・ロールバックできるようにしました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.121.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-Setup-0.121.2.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.121.2.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.121.2-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.2-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.2/Token-Monitor-0.121.2-x86_64.AppImage)

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.121.0...v0.121.2">v0.121.0...v0.121.2</a></summary>

<!-- github-generated-release-notes -->

</details>
