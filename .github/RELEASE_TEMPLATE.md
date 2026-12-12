# English

## What's changed

<!-- app-update-notes:en:start -->
### Fixed
- **Antigravity Account Manager:** Retries transient Windows file-lock errors when cleaning temporary `agy` warmup credential directories and terminates timed-out `.cmd` child process trees via `taskkill`.
- **Antigravity Account Manager:** Deduplicates case-insensitive `%APPDATA%` `state.vscdb` and `app_storage.json` candidate paths on Windows NTFS to avoid duplicate scans and writes.
- **Online conversation reader:** Normalizes Windows extended-length verbatim path prefixes (`\\?\` and `\\?\UNC\`) before root containment checks so Codex and Antigravity transcripts stored with canonicalized Windows paths load reliably.
- **Approval hooks:** Retries transient Windows lock errors (`EPERM`/`EACCES`/`EBUSY`) during atomic hook file updates and cleans up temporary `.tmp` files if a write fails.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.118.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-Setup-0.118.1.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.118.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.118.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.118.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.118.1-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.118.1-x86_64.AppImage` then run it.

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
- **Antigravity 账号管理：** 清理 `agy` 预热临时凭据目录时针对 Windows 瞬态文件锁增加退避重试，并在超时终止 `.cmd` 包装子进程时通过 `taskkill` 结束整个子进程树。
- **Antigravity 账号管理：** 在 Windows NTFS 上对 `%APPDATA%` 下的 `state.vscdb` 与 `app_storage.json` 候选路径执行大小写不敏感去重，避免重复扫描与重复写入。
- **在线会话对话解析：** 在目录边界校验前归一化 Windows 扩展长度路径前缀（`\\?\` 与 `\\?\UNC\`），修复 Codex 与 Antigravity 规范化路径在 Windows 上误报不可读的问题。
- **审批提醒钩子：** 原子更新钩子脚本时针对 Windows 瞬态文件锁（`EPERM`/`EACCES`/`EBUSY`）增加重试机制，并在写入失败时清理遗留 `.tmp` 临时文件。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.118.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-Setup-0.118.1.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.118.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.118.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.118.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.118.1-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.118.1-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.118.0...v0.118.1">v0.118.0...v0.118.1</a></summary>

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
- **Antigravity 帳號管理：** 清理 `agy` 預熱暫存憑證目錄時針對 Windows 暫態檔案鎖增加退避重試，並在逾時終止 `.cmd` 包裝子程序時透過 `taskkill` 結束整個子程序樹。
- **Antigravity 帳號管理：** 在 Windows NTFS 上對 `%APPDATA%` 下的 `state.vscdb` 與 `app_storage.json` 候選路徑執行大小寫不敏感去重，避免重複掃描與重複寫入。
- **線上工作階段對話解析：** 在目錄邊界檢查前正規化 Windows 擴充長度路徑前綴（`\\?\` 與 `\\?\UNC\`），修復 Codex 與 Antigravity 規範化路徑在 Windows 上誤報無法讀取的問題。
- **審批提醒鉤子：** 原子更新鉤子指令碼時針對 Windows 暫態檔案鎖（`EPERM`/`EACCES`/`EBUSY`）增加重試機制，並在寫入失敗時清理遺留 `.tmp` 暫存檔案。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.118.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-Setup-0.118.1.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.118.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.118.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.118.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 수정
- **Antigravity 계정 관리자:** 임시 `agy` 워밍업 자격 증명 디렉터리 정리 시 일시적인 Windows 파일 잠금 오류를 백오프 재시도하고, 시간 초과된 `.cmd` 하위 프로세스 트리를 `taskkill`로 종료합니다.
- **Antigravity 계정 관리자:** Windows NTFS에서 `%APPDATA%` 하위 `state.vscdb` 및 `app_storage.json` 후보 경로를 대소문자 구분 없이 중복 제거하여 중복 스캔과 쓰기를 방지합니다.
- **온라인 세션 대화 리더:** 루트 경로 포함 검사 전에 Windows 확장 길이 경로 접두사(`\\?\` 및 `\\?\UNC\`)를 정규화하여 정규화된 Windows 경로의 Codex 및 Antigravity 대화가 안정적으로 열리도록 수정했습니다.
- **승인 알림 훅:** 원자적 훅 파일 업데이트 시 일시적인 Windows 잠금 오류(`EPERM`/`EACCES`/`EBUSY`)를 재시도하고 쓰기 실패 시 `.tmp` 임시 파일을 정리합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.118.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-Setup-0.118.1.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.118.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.118.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.118.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 修正
- **Antigravity アカウント管理:** 一時的な `agy` ウォームアップ認証情報ディレクトリの削除時に Windows の一時的なファイルロックをバックオフ再試行し、タイムアウトした `.cmd` 子プロセスツリーを `taskkill` で終了します。
- **Antigravity アカウント管理:** Windows NTFS 上で `%APPDATA%` 配下の `state.vscdb` および `app_storage.json` 候補パスを大文字・小文字を区別せず重複排除し、重複スキャンと重複書き込みを防止します。
- **オンライン会話リーダー:** ルート境界チェックの前に Windows 拡張長パス接頭辞（`\\?\` および `\\?\UNC\`）を正規化し、正規化済み Windows パスを持つ Codex・Antigravity 会話が安定して読み込まれるようにしました。
- **承認アラートフック:** フックファイルのアトミック更新時に Windows の一時的なロックエラー（`EPERM`/`EACCES`/`EBUSY`）を再試行し、書き込み失敗時に `.tmp` 一時ファイルを確実に削除します。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.118.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-Setup-0.118.1.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.118.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.118.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.118.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.118.1/Token-Monitor-0.118.1-x86_64.AppImage)

</details>

</details>
