# English

## What's changed

<!-- app-update-notes:en:start -->
### Improved

- **AGY CLI switching isolation:** Synced Antigravity-Manager v5.0.7 switching behavior so targeting AGY CLI writes only isolated AGY CLI credential files (`~/.gemini/antigravity/antigravity-oauth-token`) without overwriting Classic or IDE shared files or WSL `state.vscdb`, and skips WSL reloads when a distro fails credential sync.
- **Antigravity 2.40+ unified credential support:** Added read/write support for the `antigravity-unified` system keyring entry and raw JSON `authStateWithContextSentinelKey` records so newer Antigravity IDE and Classic builds stay in sync during account scanning and switching.

### Fixed

- **Linux local account scan:** Strips AppImage `LD_LIBRARY_PATH` and `APPDIR` when calling `secret-tool`, supports the Linux `account` attribute for ACP entries, expands `~/` in `GEMINI_HOME`, scans `XDG_CONFIG_HOME` and remote server profiles (`~/.antigravity-server`, `~/.vscode-server`), and short-circuits repeated keyring calls when D-Bus Secret Service is unavailable.
- **Windows local account scan:** Falls back to `USERPROFILE\AppData\Roaming` when `%APPDATA%` is unset, discovers running process `--user-data-dir`, custom portable paths, and running WSL distro credentials, copies locked `state.vscdb` (`-wal`/`-shm`) to a temporary snapshot before reading, and recognizes `antigravity-acp@gemini` Windows Credential Manager entries.
- **Token deduplication and fallback:** Prioritizes live credential sources over `.bak` backups so stale backups cannot overwrite fresher tokens or inflate failure counts, ignores incompatible Gemini CLI `oauth_creds.json` files, and falls back to JWT `id_token` or local email hints when user-info lookup fails.
- **Empty scan feedback:** Displays a clear localized notice and diagnostic warning when a local IDE/CLI scan finds no accounts or when all discovered credentials fail validation, instead of reporting a silent success.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.119.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-Setup-0.119.1.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.119.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.119.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.119.1-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.119.1-x86_64.AppImage` then run it.

### Other notes

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale is bundled with this app and updated through Token Monitor releases. See **Settings → General → Advanced → Tokscale** for the version and fork build identifier. Tokscale is MIT, open-source: https://github.com/junhoyeo/tokscale

</details>

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 改进

- **AGY CLI 隔离切换：** 同步 Antigravity-Manager v5.0.7 切换策略，针对 AGY CLI 切换账号时仅写入隔离的 AGY CLI 凭据文件（`~/.gemini/antigravity/antigravity-oauth-token`），不覆盖 Classic / IDE 共享凭据与 WSL `state.vscdb`，并在某 WSL 发行版凭据同步失败时跳过该发行版重载。
- **Antigravity 2.40+ 统一凭据兼容：** 新增 `antigravity-unified` 系统密钥环条目的读写兼容及原始 JSON `authStateWithContextSentinelKey` 解析，确保新版 Antigravity IDE 与 Classic 在本地扫描和切换账号时保持同步。

### 修复

- **Linux 本地账号扫描：** 调用 `secret-tool` 前清理 AppImage 注入的 `LD_LIBRARY_PATH` / `APPDIR`，支持 Linux ACP 的 `account` 密钥环属性，展开 `GEMINI_HOME` 中的 `~/`，补充扫描 `XDG_CONFIG_HOME` 及远程服务配置目录（`~/.antigravity-server`、`~/.vscode-server`），并在 D-Bus Secret Service 不可用时短路重复探测。
- **Windows 本地账号扫描：** 在 `%APPDATA%` 缺失时回退至 `USERPROFILE\AppData\Roaming`，自动发现运行中进程的 `--user-data-dir`、便携版自定义路径及运行中 WSL 发行版凭据，读取被 IDE 锁定的 `state.vscdb`（含 `-wal`/`-shm`）时自动使用临时快照副本，并兼容识别 `antigravity-acp@gemini` 凭据条目。
- **凭据去重与回退：** 优先采用活跃凭据来源而非 `.bak` 备份文件，避免旧备份覆盖较新令牌或污染失败计数；跳过不兼容的 Gemini CLI `oauth_creds.json`，并在用户信息接口失败时回退使用 JWT `id_token` 或本地邮箱提示。
- **空扫描结果反馈：** 本地 IDE / CLI 扫描未发现任何账号或发现的凭据全部校验失败时，显示明确的多语言提示与诊断警告，不再静默提示成功。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.119.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-Setup-0.119.1.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.119.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.119.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.119.1-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.119.1-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.119.0...v0.119.1">v0.119.0...v0.119.1</a></summary>

<!-- github-generated-release-notes -->

</details>

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 改進

- **AGY CLI 隔離切換：** 同步 Antigravity-Manager v5.0.7 切換策略，針對 AGY CLI 切換帳號時僅寫入隔離的 AGY CLI 憑證檔案（`~/.gemini/antigravity/antigravity-oauth-token`），不覆蓋 Classic / IDE 共用憑證與 WSL `state.vscdb`，並在某 WSL 發行版憑證同步失敗時略過該發行版重載。
- **Antigravity 2.40+ 統一憑證相容：** 新增 `antigravity-unified` 系統金鑰圈項目的讀寫相容及原始 JSON `authStateWithContextSentinelKey` 解析，確保新版 Antigravity IDE 與 Classic 在本機掃描和切換帳號時保持同步。

### 修復

- **Linux 本機帳號掃描：** 呼叫 `secret-tool` 前清理 AppImage 注入的 `LD_LIBRARY_PATH` / `APPDIR`，支援 Linux ACP 的 `account` 金鑰圈屬性，展開 `GEMINI_HOME` 中的 `~/`，補充掃描 `XDG_CONFIG_HOME` 及遠端服務設定目錄（`~/.antigravity-server`、`~/.vscode-server`），並在 D-Bus Secret Service 不可用時短路重複探測。
- **Windows 本機帳號掃描：** 在 `%APPDATA%` 缺失時回退至 `USERPROFILE\AppData\Roaming`，自動發現執行中處理程序的 `--user-data-dir`、可攜版自訂路徑及執行中 WSL 發行版憑證，讀取被 IDE 鎖定的 `state.vscdb`（含 `-wal`/`-shm`）時自動使用暫存快照副本，並相容識別 `antigravity-acp@gemini` 憑證項目。
- **憑證去重與回退：** 優先採用活躍憑證來源而非 `.bak` 備份檔案，避免舊備份覆蓋較新權杖或污染失敗計數；略過不相容的 Gemini CLI `oauth_creds.json`，並在使用者資訊介面失敗時回退使用 JWT `id_token` 或本機電子郵件提示。
- **空掃描結果回饋：** 本機 IDE / CLI 掃描未發現任何帳號或發現的憑證全部驗證失敗時，顯示明確的多語言提示與診斷警告，不再靜默提示成功。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.119.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-Setup-0.119.1.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.119.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.119.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 개선

- **AGY CLI 격리 전환:** Antigravity-Manager v5.0.7 전환 동작을 동기화해 AGY CLI 대상 전환 시 Classic/IDE 공용 파일이나 WSL `state.vscdb`를 덮어쓰지 않고 격리된 AGY CLI 자격 증명 파일(`~/.gemini/antigravity/antigravity-oauth-token`)만 기록하며, 자격 증명 동기화에 실패한 WSL 배포판은 다시 불러오지 않습니다.
- **Antigravity 2.40+ 통합 자격 증명 지원:** `antigravity-unified` 시스템 키링 항목의 읽기/쓰기 호환과 원시 JSON `authStateWithContextSentinelKey` 파싱을 추가해 최신 Antigravity IDE와 Classic에서 계정 스캔 및 전환 시 동기화를 유지합니다.

### 수정

- **Linux 로컬 계정 스캔:** `secret-tool` 호출 전 AppImage의 `LD_LIBRARY_PATH`와 `APPDIR`를 정리하고, Linux ACP의 `account` 키링 속성을 지원하며, `GEMINI_HOME`의 `~/` 확장과 `XDG_CONFIG_HOME` 및 원격 서버 프로필(`~/.antigravity-server`, `~/.vscode-server`) 스캔을 추가하고 D-Bus Secret Service를 사용할 수 없을 때 반복 조회를 단락 처리합니다.
- **Windows 로컬 계정 스캔:** `%APPDATA%`가 비어 있을 때 `USERPROFILE\AppData\Roaming`으로 대체하고, 실행 중인 프로세스의 `--user-data-dir`, 사용자 지정 포터블 경로 및 실행 중인 WSL 배포판 자격 증명을 탐색하며, 잠긴 `state.vscdb`(`-wal`/`-shm` 포함)를 임시 스냅샷으로 복사해 읽고 `antigravity-acp@gemini` 자격 증명 항목을 인식합니다.
- **토큰 중복 제거 및 대체 처리:** 오래된 `.bak` 백업이 최신 토큰을 덮어쓰거나 실패 횟수를 부풀리지 않도록 활성 자격 증명 소스를 우선 적용하고, 호환되지 않는 Gemini CLI `oauth_creds.json`을 건너뛰며, 사용자 정보 조회 실패 시 JWT `id_token` 또는 로컬 이메일 힌트로 대체합니다.
- **빈 스캔 결과 안내:** 로컬 IDE/CLI 스캔에서 계정을 찾지 못했거나 검색된 모든 자격 증명이 검증에 실패했을 때 조용히 성공으로 처리하지 않고 명확한 다국어 안내와 진단 경고를 표시합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.119.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-Setup-0.119.1.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.119.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.119.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 改善

- **AGY CLI の分離切り替え:** Antigravity-Manager v5.0.7 の切り替え動作を同期し、AGY CLI 向けのアカウント切り替え時は Classic / IDE の共有ファイルや WSL の `state.vscdb` を上書きせず、分離された AGY CLI 認証ファイル（`~/.gemini/antigravity/antigravity-oauth-token`）のみを書き込みます。認証情報の同期に失敗した WSL ディストリビューションでは再読み込みをスキップします。
- **Antigravity 2.40+ 統合認証情報への対応:** `antigravity-unified` システムキーリング項目の読み書きと生 JSON の `authStateWithContextSentinelKey` 解析を追加し、新しい Antigravity IDE と Classic でもスキャンやアカウント切り替えの同期を維持します。

### 修正

- **Linux のローカルアカウントスキャン:** `secret-tool` 実行前に AppImage の `LD_LIBRARY_PATH` と `APPDIR` を除去し、Linux ACP の `account` 属性に対応しました。`GEMINI_HOME` の `~/` 展開や `XDG_CONFIG_HOME`・リモートサーバープロファイル（`~/.antigravity-server`、`~/.vscode-server`）のスキャンも追加し、D-Bus Secret Service が利用できない場合は重複チェックを短絡します。
- **Windows のローカルアカウントスキャン:** `%APPDATA%` 未設定時に `USERPROFILE\AppData\Roaming` へフォールバックし、実行中プロセスの `--user-data-dir`、カスタムのポータブルパス、実行中の WSL ディストリビューションの認証情報を検出します。ロックされた `state.vscdb`（`-wal`/`-shm` を含む）は一時スナップショットへコピーして読み取り、`antigravity-acp@gemini` 資格情報エントリも認識します。
- **トークンの重複排除とフォールバック:** 古い `.bak` バックアップが新しいトークンを上書きしたり失敗件数を増やしたりしないようアクティブな認証情報ソースを優先し、非互換の Gemini CLI `oauth_creds.json` を除外しました。ユーザー情報取得に失敗した場合は JWT `id_token` またはローカルのメールヒントへフォールバックします。
- **空のスキャン結果の通知:** ローカル IDE / CLI スキャンでアカウントが見つからない場合や検出された認証情報がすべて検証に失敗した場合に、無言で成功扱いせず分かりやすい多言語メッセージと診断警告を表示します。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.119.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-Setup-0.119.1.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.119.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.119.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.1/Token-Monitor-0.119.1-x86_64.AppImage)

</details>

</details>
