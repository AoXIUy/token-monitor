# English

## What's changed

<!-- app-update-notes:en:start -->
### Fixed
- **Authoritative grouped quota for Antigravity per-model breakdown:** Prefer active `RetrieveUserQuotaSummary` 5-hour/weekly group buckets over stale legacy `fetchAvailableModels` `quotaInfo` entries in the Antigravity Account Manager so expanded Claude and GPT model lists stay consistent with the live grouped quota instead of falsely showing `0%` or an outdated reset countdown; legacy `quotaInfo` remains a fallback only when no active grouped bucket is available.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.107.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-Setup-0.107.3.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.107.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.107.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.107.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.107.3-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.107.3-x86_64.AppImage` then run it.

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
- **修复 Antigravity 账号管理展开模型列表的 Claude/GPT 额度显示偏差：** 当 `RetrieveUserQuotaSummary` 已返回有效的 5 小时 / 每周分组配额桶时，单模型明细优先且统一采用该分组最严格活动桶的百分比与重置时间，不再被旧版 `fetchAvailableModels` 残留的 `0%` 或过期重置倒计时覆写；仅在无有效分组桶时回退至旧版 `quotaInfo`。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.107.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-Setup-0.107.3.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.107.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.107.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.107.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.107.3-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.107.3-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.107.2...v0.107.3">v0.107.2...v0.107.3</a></summary>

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
- **修復 Antigravity 帳號管理展開模型列表的 Claude/GPT 額度顯示偏差：** 當 `RetrieveUserQuotaSummary` 已回傳有效的 5 小時 / 每週分組配額桶時，單模型明細優先且統一採用該分組最嚴格活動桶的百分比與重置時間，不再被舊版 `fetchAvailableModels` 殘留的 `0%` 或過期重置倒數覆寫；僅在無有效分組桶時回退至舊版 `quotaInfo`。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.107.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-Setup-0.107.3.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.107.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.107.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.107.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 수정
- **Antigravity 계정 관리 모델별 상세 목록의 Claude/GPT 할당량 표시 오류 수정:** `RetrieveUserQuotaSummary`에서 활성 5시간/주간 그룹 버킷이 반환된 경우 구버전 `fetchAvailableModels`의 오래된 `quotaInfo`보다 그룹 할당량을 우선 적용해 펼친 Claude·GPT 모델 목록이 `0%`나 과거 초기화 시각으로 잘못 표시되지 않도록 수정했으며, 활성 그룹 버킷이 없을 때만 기존 `quotaInfo`로 폴백합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.107.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-Setup-0.107.3.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.107.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.107.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.107.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 修正
- **Antigravity アカウント管理のモデル別一覧における Claude/GPT クォータ表示のズレを修正：** `RetrieveUserQuotaSummary` が有効な 5 時間／週間グループバケットを返す場合、古い `fetchAvailableModels` の `quotaInfo` よりグループクォータを優先して採用するようにし、展開した Claude・GPT モデル一覧が誤って `0%` や古いリセット時刻になる問題を防ぎました（有効なグループバケットが無い場合のみ従来の `quotaInfo` にフォールバックします）。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.107.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-Setup-0.107.3.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.107.3.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.107.3-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.107.3-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.107.3/Token-Monitor-0.107.3-x86_64.AppImage)

</details>

</details>
