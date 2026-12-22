# English

## What's changed

<!-- app-update-notes:en:start -->
### Fixed

- **AGY CLI transactional account switching:** Snapshots pre-switch system keyring (`gemini:antigravity` and `gemini:antigravity-unified`) and isolated AGY CLI file (`~/.gemini/antigravity-cli/antigravity-oauth-token`) state, waits for both parallel writes to settle, and restores and verifies the original credentials whenever either write or read-back check fails so the active account indicator and stored credentials stay consistent.
- **Rollback failure warning & auto-switch pause:** When a failed AGY CLI switch cannot restore a modified credential store, surfaces localized warnings naming the affected credential targets, records the inconsistency across restarts, and automatically pauses auto-switching until a clean manual switch succeeds.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.120.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-Setup-0.120.1.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.120.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.120.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.120.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.120.1-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.120.1-x86_64.AppImage` then run it.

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

- **AGY CLI 事务性账号切换回滚：** 在写入前记录系统钥匙串（`gemini:antigravity` 与 `gemini:antigravity-unified`）及隔离 CLI 凭据文件（`~/.gemini/antigravity-cli/antigravity-oauth-token`）的原状态，等待两项并发写入全部结束后再执行回读校验；任一写入失败或回读不匹配时自动恢复并验证原状态，确保管理器活动账户与本地凭据始终一致。
- **回滚失败告警与自动切换熔断：** 当异常故障导致凭据回滚无法完成时，在界面明确提示具体可能不一致的凭据位置（系统钥匙串 / 统一钥匙串 / AGY CLI 凭据文件），跨重启保留风险提示并自动暂停自动切换，直至手动切换修复成功。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.120.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-Setup-0.120.1.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.120.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.120.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.120.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.120.1-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.120.1-x86_64.AppImage` then run it.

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

- **AGY CLI 交易式帳號切換回滾：** 在寫入前先記錄系統鑰匙圈（`gemini:antigravity` 與 `gemini:antigravity-unified`）及隔離 CLI 憑據檔案（`~/.gemini/antigravity-cli/antigravity-oauth-token`）的原狀態，等待兩項並行寫入全部完成後再執行回讀校驗；任一寫入失敗或回讀不符時自動還原並驗證原狀態，確保管理器活動帳號與本機憑據一致。
- **回滾失敗告警與自動切換熔斷：** 當異常故障導致憑據回滾無法完成時，於介面明確提示可能不一致的憑據位置（系統鑰匙圈 / 統一鑰匙圈 / AGY CLI 憑據檔案），跨重啟保留風險提示並自動暫停自動切換，直至手動切換修復成功。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.120.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-Setup-0.120.1.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.120.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.120.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.120.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 수정

- **AGY CLI 트랜잭션 계정 전환 롤백:** 쓰기 전에 시스템 키링(`gemini:antigravity` 및 `gemini:antigravity-unified`)과 격리된 AGY CLI 자격 증명 파일(`~/.gemini/antigravity-cli/antigravity-oauth-token`)의 이전 상태를 기록하고 두 병렬 쓰기가 모두 끝날 때까지 대기하며, 쓰기 또는 재읽기 검증 실패 시 원래 상태를 복원·검증하여 활성 계정과 저장된 자격 증명의 일관성을 보장합니다.
- **롤백 실패 경고 및 자동 전환 일시 중지:** 예외적인 오류로 자격 증명 롤백을 완료할 수 없을 때 불일치 가능성이 있는 자격 증명 위치(시스템 키링 / 통합 키링 / AGY CLI 자격 증명 파일)를 명확히 안내하고, 재시작 후에도 경고를 유지하며 수동 전환이 성공할 때까지 자동 전환을 자동으로 일시 중지합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.120.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-Setup-0.120.1.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.120.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.120.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.120.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 修正

- **AGY CLI トランザクション型アカウント切り替えロールバック:** 書き込み前にシステムキーリング（`gemini:antigravity` および `gemini:antigravity-unified`）と分離された AGY CLI 認証情報ファイル（`~/.gemini/antigravity-cli/antigravity-oauth-token`）の元の状態を記録し、両方の並列書き込みが完了するまで待機したうえで読み戻し検証を行い、失敗時は元の状態を復元・検証してアクティブアカウントと保存済み認証情報の整合性を保ちます。
- **ロールバック失敗時の警告と自動切り替え一時停止:** 異常終了により認証情報のロールバックを完了できない場合、不整合の可能性がある対象（システムキーリング / 統合キーリング / AGY CLI 認証情報ファイル）を画面に明示し、再起動後も警告を保持して手動切り替えが成功するまで自動切り替えを自動一時停止します。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.120.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-Setup-0.120.1.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.120.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.120.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.120.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.120.1/Token-Monitor-0.120.1-x86_64.AppImage)

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.120.0...v0.120.1">v0.120.0...v0.120.1</a></summary>

<!-- github-generated-release-notes -->

</details>
