# English

## What's changed

<!-- app-update-notes:en:start -->
### Added
- **Multi-account drag-and-drop and keyboard reordering in Antigravity Account Manager:** Reorders account cards directly via drag-and-drop or `Alt+Arrow` keys while in Default Sort (`default`), persists the updated account order on disk, and syncs sanitized Hub snapshots with the new sequence.

### Changed
- **Retired Antigravity GPT removal across UI surfaces:** Removes obsolete GPT/gpt-oss models and phantom `GPT` / `GPT-120B` capability badges across Antigravity Account Manager, main Limits, Edge Dock, and Notch views, renames the toggle and pool sort options to **Hide Claude** / **Claude 5h** / **Claude Weekly**, and automatically migrates legacy `Claude/GPT` Edge Dock pin keys.
- **Current-model quota normalization and Hub snapshot sanitization:** Filters retired `gpt*` / `openai/*` third-party models from fetched quotas, auto-switch/warmup selection, and sanitized Hub pool snapshots while keeping `Claude and GPT models` / `Claude/GPT` backward compatibility for older data.

### Fixed
- **Plugin UI harness settings and timezone-safe Hub windows:** Synchronizes missing `defaultSettings()` helpers (`normalizeHubHostBind`, `normalizeLiquidGlassTint`) in plugin Electron test harnesses and replaces hardcoded UTC midnight `endsAt` strings in built-in OpenClaw runtime tests with local-day timezone-safe bounds.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.112.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-Setup-0.112.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.112.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.112.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.112.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.112.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.112.0-x86_64.AppImage` then run it.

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
- **Antigravity 账号管理多账户拖拽与键盘排序：** 默认排序下支持鼠标拖动账号卡片或 `Alt+方向键` 直接调整账户顺序，持久化保存至本地账本并同步更新至 Hub 脱敏快照。

### 变更
- **基于现有模型移除已下线 Antigravity GPT 标识：** 清理 Antigravity 账号管理、主界面 Limits、Edge Dock 与 Notch 面板中的已下线 GPT 模型与 `GPT` / `GPT-120B` 幽灵徽章，将开关与分池排序更新为 **隐藏 Claude** / **Claude 5h** / **Claude 周**，并自动迁移旧版 `Claude/GPT` Edge Dock 固定项。
- **当前模型配额归一与 Hub 快照清洗：** 从配额解析、手动蹬额度、自动切号及 Hub 脱敏快照中过滤已下线的 `gpt*` / `openai/*` 模型并统一归组展示为 `Claude`，同时保留对旧版 `Claude/GPT` 字段的向后兼容。

### 修复
- **插件 UI 测试沙箱与跨时区 Hub 窗口边界：** 为插件 Electron UI 验证脚本补齐 `defaultSettings()` 所需的 `normalizeHubHostBind` 与 `normalizeLiquidGlassTint` 依赖，并修复内置 OpenClaw 运行时测试在负偏移时区下的本地当日时间窗口边界计算。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.112.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-Setup-0.112.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.112.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.112.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.112.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.112.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.112.0-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.111.0...v0.112.0">v0.111.0...v0.112.0</a></summary>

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
- **Antigravity 帳號管理多帳戶拖曳與鍵盤排序：** 預設排序下支援滑鼠拖曳帳號卡片或 `Alt+方向鍵` 直接調整帳戶順序，持久化儲存至本機帳本並同步更新至 Hub 脫敏快照。

### 變更
- **依現有模型移除已下線 Antigravity GPT 識別：** 清理 Antigravity 帳號管理、主畫面 Limits、Edge Dock 與 Notch 面板中的已下線 GPT 模型與 `GPT` / `GPT-120B` 幽靈徽章，將開關與分池排序更新為 **隱藏 Claude** / **Claude 5h** / **Claude 週**，並自動遷移舊版 `Claude/GPT` Edge Dock 釘選項目。
- **目前模型配額正規化與 Hub 快照清洗：** 從配額解析、手動蹬額度、自動切號及 Hub 脫敏快照中過濾已下線的 `gpt*` / `openai/*` 模型並統一歸組顯示為 `Claude`，同時保留對舊版 `Claude/GPT` 欄位的向下相容。

### 修復
- **外掛 UI 測試沙盒與跨時區 Hub 視窗邊界：** 為外掛 Electron UI 驗證指令碼補齊 `defaultSettings()` 所需的 `normalizeHubHostBind` 與 `normalizeLiquidGlassTint` 依賴，並修復內建 OpenClaw 執行期測試在負偏移時區下的本機當日時間視窗邊界計算。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.112.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-Setup-0.112.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.112.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.112.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.112.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가
- **Antigravity 계정 관리 다중 계정 드래그 앤 드롭 및 키보드 순서 변경:** 기본 정렬에서 계정 카드를 마우스 드래그 또는 `Alt+방향키`로 직접 순서를 바꿀 수 있으며, 변경 사항은 로컬 저장소에 영구 저장되고 Hub 정제 스냅샷과 동기화됩니다.

### 변경
- **현행 모델 기준 종료된 Antigravity GPT 표시 제거:** Antigravity 계정 관리, 기본 Limits, Edge Dock 및 Notch 패널에서 종료된 GPT 모델과 `GPT` / `GPT-120B` 유령 배지를 제거하고, 토글과 풀 정렬 옵션을 **Claude 숨기기** / **Claude 5h** / **Claude 주간**으로 갱신하며 기존 `Claude/GPT` Edge Dock 고정 키를 자동 마이그레이션합니다.
- **현행 모델 할당량 정규화 및 Hub 스냅샷 정리:** 수집된 할당량, 수동 활성화/자동 전환 선택, 정제된 Hub 스냅샷에서 종료된 `gpt*` / `openai/*` 모델을 제외하고 `Claude` 그룹으로 통합하면서 이전 `Claude/GPT` 데이터와의 하위 호환성을 유지합니다.

### 수정
- **플러그인 UI 테스트 하네스 설정 및 시간대 안전 Hub 윈도우:** 플러그인 Electron UI 테스트 하네스의 `defaultSettings()` 컨텍스트에 `normalizeHubHostBind`와 `normalizeLiquidGlassTint`를 동기화하고, 내장 OpenClaw 런타임 테스트의 고정 UTC 자정 경계를 로컬 날짜 기준 시간대 안전 경계로 수정했습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.112.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-Setup-0.112.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.112.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.112.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.112.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加
- **Antigravity アカウント管理のドラッグ＆ドロップ・キーボード並び替え：** デフォルト順表示中にカードのドラッグ操作または `Alt+矢印キー` でアカウント順を直接変更でき、ローカル保存と Hub サニタイズ済みスナップショットへ即座に同期されます。

### 変更
- **現行モデルに基づく終了済み Antigravity GPT 表記の整理：** Antigravity アカウント管理、メイン Limits、Edge Dock、Notch パネルから廃止済み GPT モデルと `GPT` / `GPT-120B` バッジを削除し、トグルとプール別並び替えを **Claude を非表示** / **Claude 5時間枠** / **Claude 週間枠** に変更するとともに旧 `Claude/GPT` ピン設定を自動移行します。
- **現行モデルのクォータ正規化と Hub スナップショット浄化：** 取得済みクォータ、手動ウォームアップ／自動切替候補、Hub スナップショットから廃止済み `gpt*` / `openai/*` モデルを除外して `Claude` へ統一しつつ、旧 `Claude/GPT` データへの後方互換性を維持します。

### 修正
- **プラグイン UI テストハーネス設定とタイムゾーン安全な Hub 期間境界：** プラグイン Electron UI 検証スクリプトの `defaultSettings()` コンテキストへ `normalizeHubHostBind` と `normalizeLiquidGlassTint` を補完し、組み込み OpenClaw ランタイムテストの固定 UTC 境界をローカル日付基準のタイムゾーン安全境界へ修正しました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.112.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-Setup-0.112.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.112.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.112.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.112.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.112.0/Token-Monitor-0.112.0-x86_64.AppImage)

</details>

</details>
