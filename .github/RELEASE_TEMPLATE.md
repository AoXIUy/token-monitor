# English

## What's changed

<!-- app-update-notes:en:start -->
### Added

- **Native Linux Wayland support** is now enabled by default on Wayland sessions with `--enable-wayland-ime` input method support, `token-monitor.desktop` app-id association, and a **Linux display backend** selector in **Settings → Display** (with one-click restart) to switch between Native Wayland and XWayland compatibility.
- **In-window Quota History popover** renders quota charts inside a top-layer card anchored to the hovered or clicked row when global window positioning is unavailable on native Wayland, syncing live updates and remembered window selections.

### Improved

- **Linux compositor and renderer smoothness** disables heavy SVG content blur filters on Linux, throttles appearance slider previews with `requestAnimationFrame`, batches overlay scrollbar layout reads/writes while ignoring unrelated text mutations, avoids redundant select-control DOM updates, and raises the renderer young-generation semi-space to 16 MiB.
- **Diagnostic snapshots** on Linux now include display server metadata (`displayServer`), and shortcut conflict hints call out Wayland compositor limitations when global shortcuts cannot register.

### Fixed

- On **native Wayland**, window resizes preserve previously saved screen coordinates, tray popover and initial window creation skip unsupported global positioning, tray popovers safely fall back when global cursor coordinates are unavailable, and Floating Bubble disables gracefully without clearing your saved preference.
- **Linux AppImage safe-mode restarts** preserve file-descriptor close-on-exec hygiene and clean environment relaunch handling.
<!-- app-update-notes:en:end -->

## Download

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.zip)
- **Windows Installer** — [Token-Monitor-Setup-0.131.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-Setup-0.131.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.131.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.131.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.131.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.131.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.131.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.AppImage)

The arm64 macOS app was cross-built on an Intel Mac. Its architecture and signature were checked without running it on Apple Silicon. It uses an ad-hoc signature and has no Apple notarization. macOS may block first launch. Open the DMG and drag Token Monitor to Applications. Use View release for manual updates. This build omits the WidgetKit extension.

Windows builds are unsigned and may show an unknown publisher warning. Check downloads against [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/SHA256SUMS).

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 新增

- **Linux 原生 Wayland 支持**现已在 Wayland 会话中默认启用，自动开启 `--enable-wayland-ime` 输入法支持与 `token-monitor.desktop` 窗口应用关联，并在**设置 → 显示**提供 **Linux 显示后端**切换选项及一键重启，可随时切换原生 Wayland 或 XWayland 兼容模式。
- **窗口内额度历史弹窗**在原生 Wayland 无法全局定位独立副窗口时，直接于窗口顶层锚定当前行渲染额度历史图表，并支持实时数据刷新与记住窗口维度选择。

### 改进

- **Linux 合成与渲染流畅度优化**：在 Linux 上禁用高开销的 SVG 内容模糊滤镜，使用 `requestAnimationFrame` 节流外观滑块预览，分阶段批量执行覆盖滚动条布局读写并过滤无关文本变更，减少下拉控件冗余 DOM 写入，同时将渲染进程新生代半空间提升至 16 MiB。
- Linux **诊断快照**新增显示后端信息（`displayServer`），在 Wayland 下全局快捷键注册冲突时补充合成器限制说明。

### 修复

- 在**原生 Wayland** 下调整窗口尺寸时保留既有屏幕坐标、创建主窗口与托盘弹窗时跳过不支持的全局定位、无法获取全局指针坐标时安全回退，并优雅停用悬浮球而不清除已保存偏好。
- **Linux AppImage 安全模式重启**保留文件描述符 close-on-exec 与环境变量清理逻辑。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.zip)
- **Windows 安装版** — [Token-Monitor-Setup-0.131.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-Setup-0.131.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.131.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.131.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.131.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.131.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.131.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包为 arm64，已校验架构和签名，尚未在 Apple Silicon 上运行验收。应用使用 ad-hoc 签名，未经 Apple 公证，首次打开可能受系统限制。打开 DMG，将应用拖入“应用程序”。后续通过“查看 release”手动更新。本版不含 WidgetKit 扩展。

Windows 版未签名，系统可能提示发布者未知。请对照 [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/SHA256SUMS) 核对下载文件。

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 新增

- **Linux 原生 Wayland 支援**現已在 Wayland 工作階段中預設啟用，自動開啟 `--enable-wayland-ime` 輸入法支援與 `token-monitor.desktop` 視窗應用程式關聯，並在**設定 → 顯示**提供 **Linux 顯示後端**切換選項與一鍵重新啟動，可隨時切換原生 Wayland 或 XWayland 相容模式。
- **視窗內額度歷史彈窗**在原生 Wayland 無法全域定位獨立副視窗時，直接於視窗頂層錨定目前項目顯示額度歷史圖表，並支援即時更新與記住視窗區間選擇。

### 改進

- **Linux 合成與繪製流暢度最佳化**：在 Linux 上停用高負載的 SVG 內容模糊濾鏡，使用 `requestAnimationFrame` 節流外觀滑桿預覽，分階段批次處理覆蓋捲軸的版面讀寫並忽略無關文字變動，減少下拉控制項多餘 DOM 寫入，同時將繪製程序新生代半空間提升至 16 MiB。
- Linux **診斷快照**新增顯示後端資訊（`displayServer`），並在 Wayland 下全域快速鍵衝突時補充合成器限制說明。

### 修復

- 在**原生 Wayland** 下調整視窗大小時保留原有螢幕座標、建立主視窗與系統匣彈窗時跳過不支援的全域定位、無法取得全域指標座標時安全回退，並優雅停用懸浮球而不清除已儲存偏好。
- **Linux AppImage 安全模式重新啟動**保留檔案描述符 close-on-exec 與環境變數清理機制。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.zip)
- **Windows 安裝版** — [Token-Monitor-Setup-0.131.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-Setup-0.131.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.131.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.131.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.131.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.131.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.131.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包為 arm64，已檢查架構和簽章，尚未在 Apple Silicon 上執行驗收。應用程式使用 ad-hoc 簽章，未經 Apple 公證，首次開啟時可能受到系統限制。請手動更新。本版不含 WidgetKit 延伸功能。

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가

- **Linux 네이티브 Wayland 지원**이 Wayland 세션에서 기본 활성화되며 `--enable-wayland-ime` 입력기 지원과 `token-monitor.desktop` 앱 ID 연동을 포함하고, **설정 → 표시**에서 네이티브 Wayland와 XWayland 호환 모드를 전환하고 바로 재시작할 수 있는 **Linux 표시 백엔드** 옵션을 제공합니다.
- **창 내부 한도 기록 팝오버**를 추가해 네이티브 Wayland처럼 전역 창 위치 지정이 불가능한 환경에서도 별도 외부 창 대신 현재 행에 맞춰 창 내부 최상위 카드로 한도 차트를 표시하고 실시간 갱신과 선택한 기간 기억을 유지합니다.

### 개선

- **Linux 컴포지터 및 렌더링 부드러움 개선**: Linux에서 무거운 SVG 콘텐츠 블러 필터를 비활성화하고, 외형 슬라이더 미리보기를 `requestAnimationFrame`으로 조절하며, 오버레이 스크롤바의 레이아웃 읽기/쓰기를 단계별로 일괄 처리하고 무관한 텍스트 변경을 무시하며, 선택 컨트롤의 중복 DOM 갱신을 줄이고 렌더러 young-gen semi-space를 16 MiB로 늘렸습니다.
- Linux **진단 스냅샷**에 표시 백엔드 메타데이터(`displayServer`)를 포함하고, Wayland에서 전역 단축키 충돌 시 컴포지터 제한 안내를 함께 표시합니다.

### 수정

- **네이티브 Wayland**에서 창 크기 조절 시 기존 저장 좌표를 보존하고, 트레이 팝오버와 초기 창 생성 시 지원되지 않는 전역 좌표 지정을 건너뛰며, 전역 커서 좌표를 읽을 수 없을 때 안전하게 폴백하고, 저장된 설정을 지우지 않은 채 플로팅 버블을 비활성화합니다.
- **Linux AppImage 안전 모드 재시작** 시 파일 디스크립터 close-on-exec 처리와 재실행 환경 정리가 유지되도록 수정했습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.zip)
- **Windows 설치 버전** — [Token-Monitor-Setup-0.131.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-Setup-0.131.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.131.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.131.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.131.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.131.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.131.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.AppImage)

Intel Mac에서 arm64용으로 빌드하여 아키텍처와 서명을 확인했습니다. Apple Silicon 실행 테스트는 진행하지 않았습니다. Mac 앱은 임시 서명되었으며 Apple 공증을 받지 않아 첫 실행이 차단될 수 있습니다. 수동으로 업데이트해 주세요. WidgetKit 확장은 포함되지 않습니다.

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加

- **Linux ネイティブ Wayland 対応**が Wayland セッションで標準有効になり、`--enable-wayland-ime` 入力メソッド対応や `token-monitor.desktop` のアプリ ID 連携に加え、**設定 → 表示**からネイティブ Wayland と XWayland 互換モードを切り替えてワンクリックで再起動できる **Linux 表示バックエンド**設定を追加しました。
- **ウィンドウ内の上限履歴ポップオーバー**を追加し、ネイティブ Wayland のように外部ウィンドウのグローバル座標指定ができない環境でも、対象行に合わせてウィンドウ内トップレイヤーのカードで履歴チャートを表示し、リアルタイム更新と選択ウィンドウの記憶を維持できるようにしました。

### 改善

- **Linux コンポジターおよび描画の滑らかさを改善**：Linux で負荷の高い SVG コンテンツぼかしフィルターを無効化し、外観スライダーのプレビューを `requestAnimationFrame` で間引き、オーバーレイスクロールバーのレイアウト読み書きを段階バッチ化しつつ無関係なテキスト変更を無視し、セレクト操作の冗長な DOM 更新を抑え、レンダラーの young-gen semi-space を 16 MiB に拡大しました。
- Linux の**診断スナップショット**に表示バックエンド情報（`displayServer`）を含め、Wayland でグローバルショートカットが競合した際にコンポジター制限の案内を追記しました。

### 修正

- **ネイティブ Wayland** でのウィンドウリサイズ時に既存の保存座標を保持し、トレイポップオーバーや初回ウィンドウ作成時に未対応のグローバル配置をスキップし、グローバルカーソル座標が取得できない場合も安全にフォールバックし、保存設定を消さずにフローティングバブルを無効化するようにしました。
- **Linux AppImage のセーフモード再起動**でもファイル記述子の close-on-exec 処理と再起動時の環境変数クリーンアップが維持されるようにしました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.zip)
- **Windows インストーラー** — [Token-Monitor-Setup-0.131.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-Setup-0.131.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.131.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.131.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.131.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.131.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.131.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.131.0/Token-Monitor-0.131.0-arm64.AppImage)

Intel Mac で arm64 向けにビルドし、アーキテクチャと署名を確認しました。Apple Silicon での動作は未確認です。Mac 版はアドホック署名で、Apple の公証を受けていないため、初回起動が制限される場合があります。更新は手動で行ってください。WidgetKit 拡張は含まれません。

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.130.1...v0.131.0">v0.130.1...v0.131.0</a></summary>

<!-- github-generated-release-notes -->

</details>
