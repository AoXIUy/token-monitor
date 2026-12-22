# English

## What's changed

<!-- app-update-notes:en:start -->
### Added

- **HTTPS Hub pairing:** Optionally publish a Hub through an HTTPS reverse proxy while keeping the Hub bound to localhost. Leaving the address blank keeps direct LAN or configured bind-address hosting.
- **CLI loopback Hub secrets:** `tm setup` and `tm settings` can protect a Hub that listens only on localhost with an optional shared secret, with controls to replace or remove it.
- **Tray Dashboard entry:** Open or bring the Dashboard to the front from the tray menu, including tray-only mode, alongside the fork's Antigravity Account Manager shortcut.

### Improved

- **Usage tracking:** Detects activity from additional Grok, Copilot, Antigravity and OpenCode locations via Tokscale 4.26.1 and refreshes it promptly.
- **Live scans on Windows:** Use fewer Rayon threads on Windows x64 systems with more than four CPUs.
- **Collection performance:** Avoid repeated project, watch-tree and OpenCode metadata work during repeated scans, and skip redundant sync journal writes.
- **Update notes:** Update cards now show the selected translated release notes even when a release has a long generated changelog.
- **Cost display:** Usage costs now follow the currency's precision consistently across Dashboard, tray, Edge Dock and widget views.

### Fixed

- **Antigravity limits:** The blocked five-hour lane keeps its percentage, meter and reset time when the weekly quota is exhausted.
- **Muse limits:** Provider and account names stay aligned, and empty Muse Code placeholders no longer hide a working Muse Web reading.
- **Usage range settings:** Tooltips close when buttons are toggled or moved.
- **Hub settings layout:** Connection cards no longer wrap unnecessarily.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.121.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-Setup-0.121.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.121.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.121.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.121.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.121.0-x86_64.AppImage` then run it.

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

- **HTTPS Hub 配对：** 可选通过本机 HTTPS 反向代理发布 Hub，同时将内嵌 Hub 锁定在本机回环监听；留空地址则继续使用局域网或已配置的绑定地址。
- **CLI 回环 Hub 共享密钥：** `tm setup` 和 `tm settings` 可为只在本机监听的 Hub 设置共享密钥，并支持替换或移除密钥。
- **托盘仪表板入口：** 可从托盘菜单打开仪表板或将其置于前台（仅托盘模式下同样可用），与分支内置的 Antigravity 账号管理器快捷入口并存。

### 改进

- **用量追踪：** 升级至 Tokscale 4.26.1，支持从更多 Grok、Copilot、Antigravity 和 OpenCode 位置识别活动并及时刷新。
- **Windows 实时扫描：** 在 CPU 超过四个核心的 Windows x64 系统上减少 Rayon 线程数。
- **采集与同步性能：** 重复扫描时减少重复处理项目、监听目录树和 OpenCode 会话元数据，并跳过未变更的同步日志写盘。
- **更新说明：** 即使发布说明包含较长的自动生成变更记录，更新卡片也会完整显示所选语言的更新说明。
- **费用显示：** 仪表板、托盘、侧边栏和小组件中的用量费用统一遵循各货币固有精度与舍入规则。

### 修复

- **Antigravity 额度：** 每周额度耗尽后，被阻止的五小时额度仍会显示百分比、进度条及其自带的重置倒计时。
- **Muse 额度：** 服务商和账号名称保持一致，Muse Web 已有读数时不再显示空的 Muse Code 未配置占位行。
- **用量范围设置：** 切换或移动按钮时会及时关闭工具提示。
- **Hub 设置布局：** 连接卡片不再出现不必要的换行。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.121.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-Setup-0.121.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.121.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.121.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.121.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.121.0-x86_64.AppImage` then run it.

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
### 新增

- **HTTPS Hub 配對：** 可選擇透過本機 HTTPS 反向代理發布 Hub，同時讓內嵌 Hub 只繫結本機回環；留空位址則繼續透過區域網路或已設定的繫結位址連線。
- **CLI 回環 Hub 共用密鑰：** `tm setup` 與 `tm settings` 可為只在本機監聽的 Hub 設定共用密鑰，並支援替換或移除密鑰。
- **選單列儀表板入口：** 可從系統匣選單開啟儀表板或將其帶到最前方（僅系統匣模式也能使用），與分支內建的 Antigravity 帳號管理器捷徑並存。

### 改進

- **用量追蹤：** 升級至 Tokscale 4.26.1，支援從更多 Grok、Copilot、Antigravity 與 OpenCode 位置識別活動並及時更新。
- **Windows 即時掃描：** 在 CPU 超過四個核心的 Windows x64 系統上減少 Rayon 執行緒數。
- **採集與同步效能：** 重複掃描時減少重複處理專案、監聽目錄樹與 OpenCode 會話中繼資料，並略過未變更的同步日誌寫入。
- **更新說明：** 即使發布說明包含較長的自動產生變更紀錄，更新卡片也會完整顯示所選語言的說明。
- **費用顯示：** 儀表板、選單列、側邊欄與小工具中的用量費用統一遵循各貨幣精度與捨入規則。

### 修復

- **Antigravity 額度：** 每週額度耗盡後，被阻止的五小時額度仍會顯示百分比、進度條及其重設倒數時間。
- **Muse 額度：** 服務商與帳號名稱保持一致，Muse Web 已有讀數時不再顯示空的 Muse Code 佔位列。
- **用量範圍設定：** 切換或移動按鈕時會關閉工具提示。
- **Hub 設定版面：** 連線卡片不再出現不必要的換行。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.121.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-Setup-0.121.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.121.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.121.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가

- **HTTPS Hub 페어링:** HTTPS 역방향 프록시를 통해 Hub를 게시하면서 내장 Hub는 로컬호스트에만 바인딩할 수 있습니다. 주소를 비워 두면 직접 LAN 또는 설정된 바인드 주소 연결을 유지합니다.
- **CLI 루프백 Hub 공유 비밀:** `tm setup` 및 `tm settings`에서 localhost에만 바인딩된 Hub에 선택적 공유 비밀을 설정하고 비밀을 교체하거나 삭제할 수 있습니다.
- **트레이 대시보드 항목:** 트레이 메뉴에서 대시보드를 열거나 앞으로 가져올 수 있으며(트레이 전용 모드 포함), Antigravity 계정 관리자 바로가기와 함께 제공됩니다.

### 개선

- **사용량 추적:** Tokscale 4.26.1로 추가 Grok, Copilot, Antigravity 및 OpenCode 위치의 활동을 감지하고 빠르게 반영합니다.
- **Windows 실시간 스캔:** CPU가 4개를 넘는 Windows x64 시스템에서 Rayon 스레드 수를 줄입니다.
- **수집 및 동기화 성능:** 반복 스캔에서 프로젝트, 감시 트리와 OpenCode 세션 메타데이터 중복 처리를 줄이고 불필요한 동기화 저널 쓰기를 건너뜁니다.
- **업데이트 안내:** 자동 생성 변경 기록이 긴 릴리스에서도 업데이트 카드에 선택한 언어의 안내를 표시합니다.
- **비용 표시:** 대시보드, 트레이, 가장자리 도크와 위젯의 사용 비용이 통화 정밀도를 일관되게 따릅니다.

### 수정

- **Antigravity 한도:** 주간 한도가 소진되어 차단된 5시간 한도에도 백분율, 미터와 자체 재설정 시간이 표시됩니다.
- **Muse 한도:** 공급자와 계정 이름이 일치하며, Muse Web에 읽기 값이 있으면 빈 Muse Code 자리 표시 행을 표시하지 않습니다.
- **사용량 범위 설정:** 버튼을 전환하거나 이동하면 툴팁이 닫힙니다.
- **Hub 설정 레이아웃:** 연결 카드가 불필요하게 줄바꿈되지 않습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.121.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-Setup-0.121.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.121.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.121.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加

- **HTTPS Hub ペアリング:** HTTPS リバースプロキシ経由で Hub を公開しながら、内蔵 Hub は localhost にのみバインドできます。アドレスを空欄にすると直接 LAN または設定済みバインドアドレス接続を維持します。
- **CLI のループバック Hub 共有シークレット:** `tm setup` と `tm settings` で localhost にのみバインドされた Hub に任意の共有シークレットを設定し、交換や削除もできます。
- **トレイのダッシュボード項目:** トレイメニューからダッシュボードを開くか前面に表示でき（トレイ専用モードでも利用可能）、Antigravity アカウントマネージャー項目と併用できます。

### 改善

- **使用量の追跡:** Tokscale 4.26.1 により Grok、Copilot、Antigravity、OpenCode の追加の場所でのアクティビティを検出し、すばやく反映します。
- **Windows のリアルタイムスキャン:** CPU が 4 個を超える Windows x64 システムでは Rayon スレッド数を減らします。
- **収集と同期のパフォーマンス:** 繰り返しのスキャンでプロジェクト、監視ツリー、OpenCode セッションメタデータの重複処理を省き、不要な同期ジャーナル書き込みをスキップします。
- **アップデート案内:** 自動生成された変更履歴が長いリリースでも、アップデートカードに選択した言語の案内を表示します。
- **費用の表示:** ダッシュボード、トレイ、エッジドック、ウィジェットの使用料金が通貨の精度に従って一貫して表示されます。

### 修正

- **Antigravity の上限:** 週ごとの上限でブロックされた 5 時間の上限にも、割合、メーター、独自のリセット時刻を表示します。
- **Muse の上限:** プロバイダーとアカウント名が一致し、Muse Web に読み取り値がある場合は空の Muse Code プレースホルダー行を表示しません。
- **使用量範囲の設定:** ボタンを切り替えたり移動したりするとツールチップを閉じます。
- **Hub 設定のレイアウト:** 接続カードが不必要に折り返されなくなりました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.121.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-Setup-0.121.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.121.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.121.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.121.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.121.0/Token-Monitor-0.121.0-x86_64.AppImage)

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.120.1...v0.121.0">v0.120.1...v0.121.0</a></summary>

<!-- github-generated-release-notes -->

</details>
