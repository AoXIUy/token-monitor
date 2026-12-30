# English

## What's changed

<!-- app-update-notes:en:start -->
### Fixed

- Linux AppImage launches, XWayland relaunches, in-app updates, and forked file watchers now mark inherited file descriptors close-on-exec and strip stacked `$APPDIR` environment overlays so old AppImage FUSE mounts unmount cleanly and background workers no longer inherit Chromium cache or lock handles.
- System tray updates on Linux and Windows now deduplicate unchanged icons and tooltips, stopping redundant temporary icon writes, D-Bus menu churn, and extra CPU usage during Lightweight Mode.
- Linux AppImage autostart entries (`~/.config/autostart/token-monitor.desktop`) now update automatically when in-app updates replace versioned filenames and repair stale entries whose old AppImage was removed, preserving Start at Login across upgrades.
<!-- app-update-notes:en:end -->

## Download

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.zip)
- **Windows Installer** — [Token-Monitor-Setup-0.128.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-Setup-0.128.1.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.128.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.128.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.128.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.128.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.128.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.AppImage)

The arm64 macOS app was cross-built on an Intel Mac. Its architecture and signature were checked without running it on Apple Silicon. It uses an ad-hoc signature and has no Apple notarization. macOS may block first launch. Open the DMG and drag Token Monitor to Applications. Use View release for manual updates. This build omits the WidgetKit extension.

Windows builds are unsigned and may show an unknown publisher warning. Check downloads against [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/SHA256SUMS).

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 修复

- 修复 Linux AppImage 在 Wayland 切换 XWayland 重启、应用内自更新以及 fork 文件监听子进程时的跨代文件描述符泄漏与 `$APPDIR` 环境变量叠层问题，确保旧版 AppImage FUSE 挂载能及时卸载，且后台监听进程不再继承 Chromium 缓存与锁句柄。
- 为 Linux 与 Windows 补齐系统托盘外观去重，避免轻量模式下托盘图标未变化时反复写入临时图标 PNG、触发 D-Bus 菜单重建与持续占用 CPU。
- 修复 Linux AppImage 版本更新后开机自启配置（`~/.config/autostart/token-monitor.desktop`）仍指向已删除旧版本的问题，应用内更新重命名与启动时均会自动迁移有效自启路径并保留“开机启动”状态。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.zip)
- **Windows 安装版** — [Token-Monitor-Setup-0.128.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-Setup-0.128.1.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.128.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.128.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.128.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.128.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.128.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包为 arm64，已校验架构和签名，尚未在 Apple Silicon 上运行验收。应用使用 ad-hoc 签名，未经 Apple 公证，首次打开可能受系统限制。打开 DMG，将应用拖入“应用程序”。后续通过“查看 release”手动更新。本版不含 WidgetKit 扩展。

Windows 版未签名，系统可能提示发布者未知。请对照 [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/SHA256SUMS) 核对下载文件。

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 修復

- 修復 Linux AppImage 在 Wayland 切換 XWayland 重新啟動、應用程式內自動更新以及 fork 檔案監聽子處理程序時的跨代檔案描述符洩漏與 `$APPDIR` 環境變數疊層問題，確保舊版 AppImage FUSE 掛載能即時卸載，且背景監聽程序不再繼承 Chromium 快取與鎖定控制代碼。
- 為 Linux 與 Windows 補齊系統匣外觀去重，避免輕量模式下系統匣圖示未變更時反覆寫入暫存圖示 PNG、觸發 D-Bus 選單重建並持續佔用 CPU。
- 修復 Linux AppImage 版本更新後開機自動啟動設定（`~/.config/autostart/token-monitor.desktop`）仍指向已刪除舊版本的問題，更新重新命名與啟動時都會自動遷移有效路徑並保留開機啟動狀態。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.zip)
- **Windows 安裝版** — [Token-Monitor-Setup-0.128.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-Setup-0.128.1.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.128.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.128.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.128.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.128.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.128.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包為 arm64，已檢查架構和簽章，尚未在 Apple Silicon 上執行驗收。應用程式使用 ad-hoc 簽章，未經 Apple 公證，首次開啟時可能受到系統限制。請手動更新。本版不含 WidgetKit 延伸功能。

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 수정

- Linux AppImage의 XWayland 재실행, 인앱 자동 업데이트, 파일 감시 워커 생성 시 상속되는 파일 디스크립터에 close-on-exec을 설정하고 누적된 `$APPDIR` 환경 변수 오버레이를 정리해 이전 AppImage FUSE 마운트가 깔끔하게 해제되도록 수정했습니다.
- Linux와 Windows 시스템 트레이 업데이트에 중복 방지 캐시를 적용해 라이트웨이트 모드에서 아이콘이 바뀌지 않을 때 임시 PNG 반복 쓰기와 D-Bus 메뉴 재구성을 막아 CPU 사용량을 줄였습니다.
- Linux AppImage 버전 업데이트로 파일 이름이 바뀔 때 `~/.config/autostart/token-monitor.desktop` 자동 실행 경로를 자동으로 갱신하고 삭제된 이전 버전을 가리키는 항목도 시작 시 복구하도록 수정했습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.zip)
- **Windows 설치 버전** — [Token-Monitor-Setup-0.128.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-Setup-0.128.1.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.128.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.128.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.128.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.128.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.128.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.AppImage)

Intel Mac에서 arm64용으로 빌드하여 아키텍처와 서명을 확인했습니다. Apple Silicon 실행 테스트는 진행하지 않았습니다. Mac 앱은 임시 서명되었으며 Apple 공증을 받지 않아 첫 실행이 차단될 수 있습니다. 수동으로 업데이트해 주세요. WidgetKit 확장은 포함되지 않습니다.

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 修正

- Linux AppImage の XWayland 再起動、アプリ内更新、ファイル監視ワーカー起動時に継承されるファイル記述子へ close-on-exec を設定し、重複した `$APPDIR` 環境変数を整理することで、古い AppImage の FUSE マウントが残らず Chromium キャッシュやロックのハンドル漏れを防ぐようにしました。
- Linux と Windows のシステムトレイ更新でも変更のないアイコンとツールチップの再適用を省略し、軽量モード中の一時 PNG 書き換えと D-Bus メニュー再構築による不要な CPU 消費を抑えました。
- Linux AppImage の更新でバージョン付きファイル名が置き換わった際に `~/.config/autostart/token-monitor.desktop` を自動更新し、削除された旧版を指す古い設定も起動時に修復して自動起動を維持するようにしました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.zip)
- **Windows インストーラー** — [Token-Monitor-Setup-0.128.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-Setup-0.128.1.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.128.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.128.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.128.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.128.1-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.128.1-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.128.1/Token-Monitor-0.128.1-arm64.AppImage)

Intel Mac で arm64 向けにビルドし、アーキテクチャと署名を確認しました。Apple Silicon での動作は未確認です。Mac 版はアドホック署名で、Apple の公証を受けていないため、初回起動が制限される場合があります。更新は手動で行ってください。WidgetKit 拡張は含まれません。

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.128.0...v0.128.1">v0.128.0...v0.128.1</a></summary>

<!-- github-generated-release-notes -->

</details>
