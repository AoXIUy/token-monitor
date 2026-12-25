# English

## What's changed

<!-- app-update-notes:en:start -->
### Added

- **Yearly Usage Recap:** Added an interactive yearly usage recap in the Dashboard with particle stories, a 24-hour activity clock, personality axes, shareable PNG cards, and a seasonal year-end invite banner.
- **New tools and vendor marks:** Added usage tracking for Raven and Augment Code, a LongCat model vendor mark, and aligned Gemini CLI branding.
- **Cursor browser sign-in:** Cursor limits can now sign in with the browser and renew sessions automatically.
- **Codex cloud tasks:** Usage from Codex cloud tasks started on this computer is now collected automatically.
- **Antigravity CLI account history:** Antigravity CLI quota history is now tracked by Google account identity.
- **Single third-party account titles:** When a third-party provider has a single account, cards show its renamed label or Custom profile name directly.

### Improved

- **Runtime and scanner:** Upgraded Electron to 45.8.2 and aligned with Tokscale 4.27.1, including MiniMax advisor usage.
- **Collection and Hub performance:** Uses native recursive file watching on Windows, tail scans for large Claude and Codex transcripts, indexed OpenCode queries, and single-pass Hub stats aggregation.
- **Dashboard and Edge Dock:** Dashboard honors text size and zoom settings, and Edge Dock uses stepped running and waiting animations.

### Fixed

- **Windows scaling and tray:** Windows app windows, floating bubbles, and tray popovers no longer grow under fractional display scaling, and tray dismissal is more reliable.
- **Multi-device sync:** Fixed-range sessions stay intact when a device sleeps past midnight, and oversized uploads keep 30-day token details.
- **Provider accuracy:** WorkBuddy follows turn state through tool steps and sub-agents and counts unexpired exhausted credit packages; Muse web usage detection and Volcengine shared-plan status are fixed.
- **Antigravity and window lifecycle:** Antigravity side questions end cleanly from their conversation database, and closing the last main window quits cleanly when auxiliary surfaces remain open.
<!-- app-update-notes:en:end -->

## Download

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-arm64.zip)
- **Windows Installer** — [Token-Monitor-Setup-0.123.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-Setup-0.123.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.123.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.123.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.123.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-x86_64.AppImage)

The arm64 app was cross-built on an Intel Mac. Its architecture and signature were checked without running it on Apple Silicon. It uses an ad-hoc signature and has no Apple notarization. macOS may block first launch. Open the DMG and drag Token Monitor to Applications. Use View release for manual updates. This build omits the WidgetKit extension.

Windows builds are unsigned and may show an unknown publisher warning. Check downloads against [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/SHA256SUMS).

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 新增

- **年度用量回顾：** 仪表板新增交互式年度回顾，支持粒子动画叙事、24 小时作息时钟、使用性格象限、可定制 PNG 分享卡及岁末邀约入口。
- **新工具与品牌标识：** 新增 Raven 与 Augment Code 用量追踪、LongCat 模型品牌标识，并统一 Gemini CLI 品牌色。
- **Cursor 浏览器登录：** Cursor 额度现支持浏览器登录并自动续期会话。
- **Codex 云端任务采集：** 自动统计在本机发起的 Codex 云端任务用量。
- **Antigravity CLI 账号历史：** Antigravity CLI 额度历史按 Google 账号身份独立追踪。
- **单一第三方账号标题：** 第三方服务商仅含单个账号时，卡片直接显示重命名标签或 Custom 配置名称。

### 改进

- **运行时与扫描器：** 升级 Electron 至 45.8.2 并对齐 Tokscale 4.27.1，新增 MiniMax advisor 用量统计。
- **采集与 Hub 性能：** Windows 启用原生递归目录监听，大型 Claude/Codex 日志改为尾部扫描，OpenCode 使用索引查询，Hub 每次更新仅聚合一次统计。
- **仪表板与侧边栏：** 仪表板遵循字体大小与缩放设置，Edge Dock 运行与等待动画改为低开销分步渲染。

### 修复

- **Windows 缩放与托盘：** 修复小数倍显示缩放下主窗口、悬浮球与托盘弹窗不断变大的问题，并提升托盘收起稳定性。
- **多设备同步：** 修复设备跨午夜休眠后丢失固定区间会话的问题，并在超大上传中保留近 30 天 Token 明细。
- **服务商读数修正：** WorkBuddy 回合状态覆盖工具步骤与子代理并计入未过期但已耗尽的积分包；修复 Muse 网页用量接口定位与火山引擎共享套餐连接状态。
- **Antigravity 与窗口生命周期：** 从对话数据库准确结束 Antigravity 侧栏提问状态，并在辅助浮窗存在时关闭最后一个主窗口后正常退出。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-arm64.zip)
- **Windows 安装版** — [Token-Monitor-Setup-0.123.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-Setup-0.123.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.123.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.123.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.123.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-x86_64.AppImage)

Mac 版在 Intel Mac 上交叉打包为 arm64，已校验架构和签名，尚未在 Apple Silicon 上运行验收。应用使用 ad-hoc 签名，未经 Apple 公证，首次打开可能受系统限制。打开 DMG，将应用拖入“应用程序”。后续通过“查看 release”手动更新。本版不含 WidgetKit 扩展。

Windows 版未签名，系统可能提示发布者未知。请对照 [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/SHA256SUMS) 核对下载文件。

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 新增

- **年度用量回顧：** 儀表板新增互動式年度回顧，提供粒子動畫敘事、24 小時活動時鐘、使用性格象限、可自訂 PNG 分享卡與歲末邀約入口。
- **新工具與品牌標示：** 新增 Raven 與 Augment Code 用量追蹤、LongCat 模型品牌標示，並對齊 Gemini CLI 品牌色。
- **Cursor 瀏覽器登入：** Cursor 額度現支援瀏覽器登入並自動續期工作階段。
- **Codex 雲端任務收集：** 自動統計於本機發起的 Codex 雲端任務用量。
- **Antigravity CLI 帳號歷史：** Antigravity CLI 額度歷史依 Google 帳號身分獨立追蹤。
- **單一第三方帳號標題：** 第三方服務商僅有單一帳號時，卡片直接顯示重新命名標籤或 Custom 設定檔名稱。

### 改進

- **執行環境與掃描器：** 升級 Electron 至 45.8.2 並對齊 Tokscale 4.27.1，納入 MiniMax advisor 用量統計。
- **收集與 Hub 效能：** Windows 啟用原生遞迴監聽，大型 Claude 與 Codex 紀錄改用尾端掃描，OpenCode 採用索引查詢，Hub 每次更新僅彙整一次統計。
- **儀表板與側邊欄：** 儀表板遵循文字大小與縮放設定，Edge Dock 執行與等待動畫改為分段步進繪製。

### 修復

- **Windows 縮放與系統列：** 修復小數倍顯示縮放下主視窗、懸浮球與系統列彈窗持續變大的問題，並提升系統列收合穩定性。
- **多裝置同步：** 修復裝置跨午夜休眠後遺失固定區間工作階段的問題，並於超大上傳中保留近 30 天 Token 明細。
- **服務商讀數修正：** WorkBuddy 回合狀態追蹤工具步驟與子代理並計入未過期但已耗盡的點數包；修復 Muse 網頁用量端點偵測與火山引擎共用方案連線狀態。
- **Antigravity 與視窗生命週期：** 自對話資料庫正確結束 Antigravity 側欄提問狀態，並在輔助浮窗存在時關閉最後一個主視窗後正常結束程式。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-arm64.zip)
- **Windows 安裝版** — [Token-Monitor-Setup-0.123.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-Setup-0.123.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.123.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.123.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.123.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-x86_64.AppImage)

Mac 版在 Intel Mac 上交叉打包為 arm64，已檢查架構和簽章，尚未在 Apple Silicon 上執行驗收。應用程式使用 ad-hoc 簽章，未經 Apple 公證，首次開啟時可能受到系統限制。請手動更新。本版不含 WidgetKit 延伸功能。

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가

- **연간 사용량 회고:** 대시보드에 파티클 스토리, 24시간 활동 시계, 성향 축, 공유용 PNG 카드 및 연말 초대 배너를 갖춘 연간 회고를 추가했습니다.
- **새 도구 및 브랜드 표식:** Raven과 Augment Code 사용량 추적을 추가하고 LongCat 모델 브랜드 표식 및 Gemini CLI 색상을 통일했습니다.
- **Cursor 브라우저 로그인:** Cursor 할당량에서 브라우저 로그인과 세션 자동 갱신을 지원합니다.
- **Codex 클라우드 작업 수집:** 이 컴퓨터에서 시작한 Codex 클라우드 작업 사용량을 자동으로 수집합니다.
- **Antigravity CLI 계정 이력:** Antigravity CLI 할당량 이력을 Google 계정별로 구분해 추적합니다.
- **단일 서드파티 계정 제목:** 서드파티 공급자에 계정이 하나만 있을 때 카드 제목에 사용자 지정 이름 또는 Custom 프로필 이름을 바로 표시합니다.

### 개선

- **런타임 및 스캐너:** Electron을 45.8.2로 올리고 Tokscale 4.27.1에 맞춰 MiniMax advisor 사용량 집계를 반영했습니다.
- **수집 및 Hub 성능:** Windows 기본 재귀 파일 감시, 대용량 Claude·Codex 로그 꼬리 스캔, OpenCode 인덱스 쿼리, Hub 단일 패스 집계를 적용했습니다.
- **대시보드 및 Edge Dock:** 대시보드가 글자 크기와 확대 설정을 반영하며 Edge Dock의 실행·대기 애니메이션을 단계형으로 최적화했습니다.

### 수정

- **Windows 배율 및 트레이:** 소수 배율 디스플레이 환경에서 앱 창, 플로팅 버블, 트레이 팝오버가 커지는 문제를 수정하고 트레이 닫힘 동작을 안정화했습니다.
- **다중 기기 동기화:** 자정을 넘어 절전된 기기에서도 고정 기간 세션이 유지되며, 대용량 업로드에서도 30일 토큰 세부 정보가 보존됩니다.
- **공급자 집계 수정:** WorkBuddy 턴 상태가 도구 단계와 서브 에이전트를 따라가며 만료 전 소진된 크레딧 패키지도 집계합니다. Muse 웹 사용량 탐색과 Volcengine 공유 요금제 상태도 수정했습니다.
- **Antigravity 및 창 수명 주기:** Antigravity 보조 질문이 대화 데이터베이스 기준으로 정확히 종료되며, 보조 창이 열린 상태에서 마지막 주 창을 닫아도 정상 종료됩니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-arm64.zip)
- **Windows 설치 버전** — [Token-Monitor-Setup-0.123.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-Setup-0.123.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.123.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.123.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.123.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-x86_64.AppImage)

Intel Mac에서 arm64용으로 빌드하여 아키텍처와 서명을 확인했습니다. Apple Silicon 실행 테스트는 진행하지 않았습니다. Mac 앱은 임시 서명되었으며 Apple 공증을 받지 않아 첫 실행이 차단될 수 있습니다. 수동으로 업데이트해 주세요. WidgetKit 확장은 포함되지 않습니다.

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加

- **年間利用振り返り：** ダッシュボードにパーティクル演出、24 時間アクティビティクロック、利用タイプ診断、共有用 PNG カード作成、年末案内バナーを備えた年間振り返りを追加しました。
- **新ツールとブランド表示：** Raven と Augment Code の利用追跡、LongCat モデルブランド表示を追加し、Gemini CLI の配色を統一しました。
- **Cursor ブラウザサインイン：** Cursor 残量でブラウザサインインとセッション自動更新に対応しました。
- **Codex クラウドタスク収集：** この PC から開始した Codex クラウドタスクの利用量を自動で集計します。
- **Antigravity CLI アカウント履歴：** Antigravity CLI の残量履歴を Google アカウントごとに追跡します。
- **単一サードパーティアカウント表示：** サードパーティプロバイダーのアカウントが 1 件のとき、カード見出しにカスタム名または Custom プロファイル名を直接表示します。

### 改善

- **ランタイムとスキャナー：** Electron を 45.8.2 に更新し、MiniMax advisor の集計を含む Tokscale 4.27.1 に対応しました。
- **収集と Hub の性能：** Windows のネイティブ再帰監視、大規模な Claude・Codex ログの末尾スキャン、OpenCode のインデックスクエリ、Hub の単一パス集計に対応しました。
- **ダッシュボードと Edge Dock：** ダッシュボードが文字サイズと拡大率設定を反映し、Edge Dock の実行・待機アニメーションを段階描画に最適化しました。

### 修正

- **Windows スケーリングとトレイ：** 小数倍率ディスプレイ環境でメインウィンドウ、フローティングバブル、トレイポップオーバーが拡大し続ける問題とトレイ開閉の安定性を修正しました。
- **複数デバイス同期：** 深夜をまたいでスリープした端末でも固定期間セッションが保持され、大容量アップロードでも 30 日分のトークン内訳を維持します。
- **プロバイダー集計の修正：** WorkBuddy のターン状態がツール実行とサブエージェントに追従し、期限内の使い切りクレジットも計上します。Muse Web の取得と Volcengine 共有プランの状態も修正しました。
- **Antigravity とウィンドウ終了処理：** Antigravity の補助質問が会話データベースに基づいて適切に終了し、補助ウィンドウが残っていても最後のメインウィンドウを閉じた際に正常終了します。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-arm64.zip)
- **Windows インストーラー** — [Token-Monitor-Setup-0.123.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-Setup-0.123.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.123.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.123.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.123.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.123.0/Token-Monitor-0.123.0-x86_64.AppImage)

Intel Mac で arm64 向けにビルドし、アーキテクチャと署名を確認しました。Apple Silicon での動作は未確認です。Mac 版はアドホック署名で、Apple の公証を受けていないため、初回起動が制限される場合があります。更新は手動で行ってください。WidgetKit 拡張は含まれません。

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.122.1...v0.123.0">v0.122.1...v0.123.0</a></summary>

<!-- github-generated-release-notes -->

</details>
