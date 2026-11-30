# English

## What's changed

<!-- app-update-notes:en:start -->
### Added
- **Redesigned Usage Dashboard:** View live usage, quotas, and active sessions in one view, follow activity in Live Flow or interactive 3D usage history, customize independent window/quota preferences, and browse usage-ordered workspace tool icons with token shares.
- **Edge Dock Yesterday and Antigravity quota groups:** Add a Yesterday usage item showing tokens and estimated cost, and choose which Antigravity model quota group appears in the dock.
- **Session tool subtotal:** Select a tool in Sessions to display its tokens, estimated cost, and percentage share of the period total above the list.
- **Automatic Amp sync:** Update Amp thread usage automatically when tracking is enabled and Amp CLI is signed in.
- **Antigravity context usage:** Show context window usage for supported T3 Code ACP and Antigravity CLI sessions.
- **Compact detail tokens and Hermes Agent grouping:** Add a default-off setting to show compact token counts in breakdowns and session details with click-to-toggle exact values, and group delegated Hermes Agent subagent sessions under their parent.

### Changed
- **On-demand Reasonix sessions:** Load local Reasonix session records on demand so Reasonix usage remains included in overall totals while Reasonix sessions are excluded from project breakdowns.

### Improved
- **Proxy-aware Desktop Hub sync:** Route remote Hub requests through the desktop app proxy settings when no custom CA override requires direct pinning.
- **Live Flow animations:** Render connection pulses with smoother canvas waveguide sweeps synced to card highlights while reducing card repaint and off-screen animation overhead.
- **Hermes Agent activity and timing:** Track session recency from the latest recorded activity and compute per-request duration and estimated costs when request logs are available.
- **Antigravity scans and tray icons:** Speed up repeat Antigravity conversation database scans when unchanged and rasterize tray provider icons on demand.
- **Desktop list dividers and Live Velocity:** Soften row separators across the widget, Dashboard, and Edge Dock, and keep the Live Velocity list height stable with scrolling for more than three active models.

### Fixed
- **Synced all-time projects and model speeds:** Keep all-time project breakdowns and per-model live speeds complete via paged recovery on Node Hub and Cloudflare Worker when sync uploads reach the size limit.
- **Distinct quota warning colors:** Separate low and exhausted quota warning colors from provider brand colors on Home and the Usage Dashboard.
- **Loading layout skeletons and single-device scope:** Keep Widget and Dashboard card layouts steady while loading or empty, hide the device selector in single-device local mode, and only report no usage history when zero usage is confirmed.
- **Edge Dock fixed-range totals:** Display matching local or synced totals for This week, Last 7 days, and Last 30 days in Edge Dock even when History is disabled.
- **Dashboard reasoning effort:** Display recorded reasoning effort alongside the model name in Live Flow and Sessions.
- **Antigravity probing on Windows and macOS sign-in:** Fix local Windows account probe timeouts via native TCP table lookup and recognize Antigravity IDE installations for macOS Google sign-in.
- **Codex Work attribution and Home heatmap:** Fall back to the configured thread model for local Codex Work usage and keep the Home activity heatmap anchored to recent weeks on resize.
- **Tokscale collection resilience and narrow Settings:** Keep collecting usage for supported tools if Tokscale rejects a saved tool during capability probing, and keep Settings section titles readable at narrow widths.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.108.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-Setup-0.108.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.108.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.108.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.108.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.108.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.108.0-x86_64.AppImage` then run it.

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
- **全新设计的使用仪表板：** 一览实时用量、额度和活跃会话，支持通过实时流向与交互式 3D 视图查看历史用量，独立配置窗口与额度偏好，并按用量排序展示工作区工具图标与占比。
- **Edge Dock 昨日用量与 Antigravity 额度分组：** 可添加「昨日」用量项查看 Token 与预估费用，并可选择侧边栏展示的模型额度分组。
- **会话工具小计：** 在会话列表选中工具后，上方将展示该工具的 Token、预估费用及其占本期总 Token 的比例。
- **Amp 自动同步：** 启用 Amp 追踪并登录 Amp CLI 后，自动同步并更新线程用量。
- **Antigravity 上下文用量：** 支持在受支持的 T3 Code ACP 与 Antigravity CLI 会话中查看上下文窗口用量。
- **明细 Token 紧凑显示与 Hermes Agent 归组：** 新增默认关闭的紧凑单位开关，支持点击明细数值临时切换为精确计数；同时支持将受委派的 Hermes Agent 子会话归入父会话展示。

### 变更
- **Reasonix 会话按需加载：** 本机 Reasonix 会话记录改为按需读取；其用量仍计入总体统计，但不再纳入项目分布明细。

### 改进
- **支持代理的桌面端 Hub 同步：** 连接远程 Hub 时遵循桌面端代理设置（配置自定义 CA 固定时继续保留直连校验）。
- **实时流向动画性能：** 连线光效升级为平滑的 Canvas 波导脉冲并与卡片高亮同步，同时降低卡片重绘与离屏动画开销。
- **Hermes Agent 活跃时间与耗时计算：** 根据最新活动记录判定会话活跃顺序，并在存在请求日志时按次统计输出耗时与预估费用。
- **Antigravity 扫描与托盘内存优化：** 会话数据库未变化时显著加快重复扫描，并改为按需栅格化托盘提供者图标。
- **桌面列表分隔线与实时速率稳定性：** 柔化小组件、仪表板和 Edge Dock 的分隔线，并在超过三个活跃模型时为实时速率列表提供固定高度滚动展示。

### 修复
- **同步累计项目明细与模型速率：** 当 Node Hub 或 Cloudflare Worker 同步数据达到载荷上限时，通过分页恢复机制完整保留累计项目明细与各模型实时速率。
- **区分额度警告与厂商配色：** 在首页与使用仪表板中使用独立的低余量与已耗尽警示颜色，避免与厂商主题色混淆。
- **加载态骨架占位与单设备筛选：** 数据尚未到达或为空时保持小组件与仪表板卡片布局稳定，本地单设备模式下隐藏设备选择器，仅在确认零用量时提示暂无历史记录。
- **Edge Dock 固定区间用量显示：** 存在本地或同步汇总数据时，关闭历史记录仍可在 Edge Dock 查看本周、最近 7 天与最近 30 天用量。
- **仪表板推理强度展示：** 在实时流向与会话卡片的模型名称旁展示已记录的推理强度。
- **Windows Antigravity 探测与 macOS 登录识别：** 通过原生 TCP 表查找修复 Windows 本机账号探测超时，并在 macOS 上兼容 Antigravity IDE 安装路径的 Google 登录。
- **Codex Work 模型归因与首页热图定位：** 缺少回合模型时回退到线程配置模型统计本机 Codex Work 用量，并在调整窗口尺寸时保持首页活动热图停留在最近几周。
- **Tokscale 探测容错与窄窗口设置标题：** 当扫描器因兼容性检查拒绝某个已保存工具时仍继续收集其他受支持工具的用量，并确保窄窗口下设置分区标题完整可读。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.108.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-Setup-0.108.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.108.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.108.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.108.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.108.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.108.0-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.107.3...v0.108.0">v0.107.3...v0.108.0</a></summary>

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
- **全新設計的使用儀表板：** 一覽即時用量、額度與活躍會話，支援透過即時流向與互動式 3D 檢視查看歷史用量，獨立設定視窗與額度偏好，並依用量排序顯示工作區工具圖示與佔比。
- **Edge Dock 昨日用量與 Antigravity 額度分組：** 可新增「昨日」用量項目查看 Token 與預估費用，並可選擇側邊欄顯示的模型額度分組。
- **會話工具小計：** 在會話清單選取工具後，上方會顯示該工具的 Token、預估費用及其佔本期總 Token 的比例。
- **Amp 自動同步：** 啟用 Amp 追蹤並登入 Amp CLI 後，自動同步並更新執行緒用量。
- **Antigravity 上下文用量：** 支援在支援的 T3 Code ACP 與 Antigravity CLI 會話中查看上下文視窗用量。
- **明細 Token 簡寫顯示與 Hermes Agent 分組：** 新增預設關閉的簡寫單位開關，支援點擊明細數值暫時切換為精確計數；同時支援將受委派的 Hermes Agent 子會話歸入父會話顯示。

### 變更
- **Reasonix 會話依需求載入：** 本機 Reasonix 會話記錄改為依需求讀取；其用量仍計入整體統計，但不再納入專案分布明細。

### 改進
- **支援代理的桌面版 Hub 同步：** 連線遠端 Hub 時遵循桌面應用程式的代理設定（設定自訂 CA 憑證固定時保留直連校驗）。
- **即時流向動畫效能：** 連線光效升級為流暢的 Canvas 波導脈衝並與卡片高亮同步，同時降低卡片重繪與離屏動畫開銷。
- **Hermes Agent 活躍時間與耗時計算：** 依最近一次活動記錄判定會話活躍順序，並在有請求記錄時按次統計輸出耗時與預估費用。
- **Antigravity 掃描與系統匣記憶體最佳化：** 會話資料庫未變更時加快重複掃描速度，並改為依需求點陣化系統匣提供者圖示。
- **桌面清單分隔線與即時速度穩定性：** 柔化小工具、儀表板與 Edge Dock 的分隔線，並在超過三個活躍模型時為即時速度清單提供固定高度捲動檢視。

### 修復
- **同步累計專案明細與模型速度：** 當 Node Hub 或 Cloudflare Worker 同步資料達到上限時，透過分頁恢復機制完整保留累計專案明細與各模型即時速度。
- **區分額度警告與廠商配色：** 在首頁與使用儀表板中使用獨立的低餘量與已耗盡警示顏色，避免與廠商主題色混淆。
- **載入骨架佔位與單裝置範圍：** 資料尚未到達或為空時維持小工具與儀表板卡片版面穩定，本機單裝置模式下隱藏裝置選擇器，僅在確認零用量時提示尚無歷史記錄。
- **Edge Dock 固定區間用量顯示：** 有相符的本機或同步彙總資料時，關閉歷史記錄仍可在 Edge Dock 查看本星期、最近 7 日與最近 30 日用量。
- **儀表板推理強度顯示：** 在即時流向與會話卡片的模型名稱旁顯示已記錄的推理強度。
- **Windows Antigravity 偵測與 macOS 登入辨識：** 透過原生 TCP 表查詢修復 Windows 本機帳號偵測逾時，並在 macOS 上相容 Antigravity IDE 安裝名稱的 Google 登入。
- **Codex Work 模型歸因與主頁熱圖定位：** 缺少回合模型時回退至執行緒設定模型統計本機 Codex Work 用量，並在調整視窗大小時維持主頁活動熱圖停留在最近幾週。
- **Tokscale 偵測容錯與窄視窗設定標題：** 當掃描器因相容性檢查拒絕某個已儲存工具時仍繼續收集其他支援工具的用量，並確保窄視窗下設定區段標題清楚可讀。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.108.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-Setup-0.108.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.108.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.108.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.108.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가
- **새롭게 디자인한 사용 대시보드:** 실시간 사용량, 한도, 활성 세션을 한눈에 확인하고 실시간 흐름과 인터랙티브 3D 기록 보기를 제공하며, 독립된 창·한도 설정과 사용량 순 워크스페이스 도구 아이콘·비중 표시를 지원합니다.
- **Edge Dock 어제 사용량 및 Antigravity 한도 그룹:** 어제 토큰과 예상 비용 항목을 추가하고 가장자리 도크에 표시할 Antigravity 모델 한도 그룹을 선택할 수 있습니다.
- **세션 도구별 소계:** 세션 목록에서 도구를 선택하면 상단에 해당 도구의 토큰, 예상 비용, 기간 전체 토큰 대비 비중을 표시합니다.
- **Amp 자동 동기화:** Amp 추적을 켜고 Amp CLI에 로그인하면 스레드 사용량이 자동으로 갱신됩니다.
- **Antigravity 컨텍스트 사용량:** 지원되는 T3 Code ACP 및 Antigravity CLI 세션의 컨텍스트 창 사용량을 표시합니다.
- **상세 토큰 축약 표시 및 Hermes Agent 그룹화:** 세부 내역과 세션 상세에서 토큰 수를 축약해 보여 주고 클릭 시 정확한 값으로 임시 전환하는 설정을 추가했으며, 위임된 Hermes Agent 하위 세션을 상위 세션 아래에 묶어 표시합니다.

### 변경
- **Reasonix 세션 온디맨드 로드:** 로컬 Reasonix 세션 기록을 필요할 때만 불러옵니다. 사용량은 전체 합계에 유지되지만 프로젝트 내역 집계에서는 제외됩니다.

### 개선
- **프록시를 지원하는 데스크톱 Hub 동기화:** 원격 Hub 요청 시 데스크톱 앱의 프록시 설정을 적용하며 사용자 지정 CA 피닝이 필요한 경우에는 기존 검증을 유지합니다.
- **실시간 흐름 애니메이션 최적화:** 카드 강조와 동기화되는 부드러운 Canvas 웨이브가이드 펄스를 적용해 카드 다시 그리기와 화면 밖 애니메이션 부하를 줄였습니다.
- **Hermes Agent 활동 시각 및 요청별 소요 시간:** 최신 기록 활동을 기준으로 세션 최신 순서를 판별하고 요청 로그가 있으면 요청별 소요 시간과 예상 비용을 계산합니다.
- **Antigravity 스캔 속도 및 트레이 메모리 개선:** 대화 DB가 변경되지 않았을 때 반복 스캔 속도를 높이고 트레이 제공자 아이콘을 필요 시점에만 래스터화합니다.
- **데스크톱 목록 구분선 및 실시간 속도 안정화:** 위젯, 대시보드, Edge Dock의 구분선을 옅게 다듬고 활성 모델이 4개 이상일 때도 실시간 속도 목록의 높이를 유지한 채 스크롤할 수 있습니다.

### 수정
- **동기화된 전체 기간 프로젝트 및 모델 속도 보존:** Node Hub와 Cloudflare Worker 업로드가 크기 제한에 도달하더라도 페이지 복구를 통해 전체 프로젝트 내역과 모델별 실시간 속도를 유지합니다.
- **한도 경고 색상 분리:** 홈과 사용 대시보드에서 부족 경고와 소진 경고 색상을 제공업체 브랜드 색상과 구분해 표시합니다.
- **로딩 레이아웃 스켈레톤 및 단일 기기 범위:** 데이터가 로드 중이거나 비어 있을 때 위젯과 대시보드 카드 레이아웃을 유지하고, 단일 기기 로컬 모드에서는 기기 선택기를 숨기며, 0 사용량이 확인된 경우에만 기록 없음을 표시합니다.
- **Edge Dock 고정 기간 합계 표시:** 기록이 꺼져 있어도 일치하는 로컬 또는 동기화 집계가 있으면 이번 주, 최근 7일, 최근 30일 사용량을 표시합니다.
- **대시보드 추론 강도 표시:** 실시간 흐름과 세션의 모델 이름 옆에 기록된 추론 강도를 표시합니다.
- **Windows Antigravity 탐색 및 macOS 로그인 인식:** 네이티브 TCP 테이블 조회로 Windows 로컬 계정 탐색 시간 초과를 해결하고 macOS에서 Antigravity IDE 설치 경로의 Google 로그인을 지원합니다.
- **Codex Work 모델 귀속 및 홈 히트맵 유지:** 턴 모델 정보가 없을 때 스레드 설정 모델로 로컬 Codex Work 사용량을 귀속하고 창 크기를 조절해도 홈 활동 히트맵이 최근 주를 유지하도록 수정했습니다.
- **Tokscale 탐지 오류 복구 및 좁은 설정 창:** 스캐너가 호환성 검사로 저장된 도구를 거부하더라도 지원되는 다른 도구 수집을 계속하며 좁은 창 폭에서도 설정 섹션 제목이 잘리지 않습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.108.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-Setup-0.108.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.108.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.108.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.108.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加
- **使用状況ダッシュボードを刷新：** ライブ使用量、クォータ、アクティブセッションをまとめて確認でき、ライブフローや対話型 3D 履歴、独立したウィンドウ・クォータ設定、使用量順のワークスペースツールアイコンと割合表示に対応しました。
- **Edge Dock の昨日使用量と Antigravity クォータグループ：** トークンと推定コストの「昨日」項目を追加し、表示する Antigravity モデルグループを選択できるようにしました。
- **セッションのツール別小計：** セッション一覧でツールを選択すると、そのツールのトークン数、推定コスト、期間全体のトークン数に占める割合を一覧上部に表示します。
- **Amp の自動同期：** Amp トラッキングを有効にして Amp CLI にログインしている場合、スレッド使用量を自動で更新します。
- **Antigravity のコンテキスト使用量：** 対応する T3 Code ACP および Antigravity CLI セッションのコンテキストウィンドウ使用量を表示します。
- **詳細トークンの短縮表示と Hermes Agent グループ化：** 内訳とセッション詳細のトークン数を短縮表示しクリックで一時的に正確な値へ切り替えられる設定（初期値オフ）を追加し、委任された Hermes Agent サブセッションを親セッション配下にまとめました。

### 変更
- **Reasonix セッションのオンデマンド読み込み：** ローカルの Reasonix セッション記録をオンデマンド読み込みに変更しました。全体集計には引き続き含まれますが、プロジェクト内訳からは除外されます。

### 改善
- **プロキシ対応のデスクトップ Hub 同期：** カスタム CA ピニングが不要なリモート Hub 接続でデスクトップアプリのプロキシ設定に従うようにしました。
- **ライブフローのアニメーション最適化：** カードのハイライトと同期する滑らかな Canvas 導波パルスへ移行し、カードの再描画と画面外アニメーション負荷を削減しました。
- **Hermes Agent のアクティビティと所要時間計算：** 最後に記録されたアクティビティでセッションの最新性を判定し、リクエストログがある場合はリクエストごとの所要時間と推定コストを算出します。
- **Antigravity スキャンとトレイアイコンの省メモリ化：** 会話 DB に変更がない場合の再スキャンを高速化し、トレイアイコンのラスタライズをオンデマンド化しました。
- **デスクトップ一覧の区切り線とライブ速度の安定化：** ウィジェット、ダッシュボード、Edge Dock の区切り線を柔らかくし、アクティブモデルが 4 つ以上ある場合もライブ速度一覧の高さを固定してスクロール表示できるようにしました。

### 修正
- **同期済み全期間プロジェクトとモデル別速度の保持：** Node Hub や Cloudflare Worker への同期がサイズ上限に達しても、ページ分割リカバリーにより全期間プロジェクト内訳とモデル別のライブ速度を維持します。
- **クォータ警告色の分離：** ホームと使用状況ダッシュボードで、残量低下と使い切りの警告色をプロバイダーのブランド色から分離しました。
- **読み込み中スケルトンと単一デバイス表示：** 読み込み中や空状態でもウィジェットとダッシュボードのレイアウトを崩さず、単一デバイスのローカルモードではデバイス選択を隠し、使用量ゼロが確認された場合のみ履歴なしを表示します。
- **Edge Dock の固定期間集計：** 履歴がオフでも、一致するローカルまたは同期済みの集計があれば Edge Dock に今週・過去 7 日・過去 30 日の使用量を表示します。
- **ダッシュボードの推論強度表示：** ライブフローとセッションで、モデル名の横に記録された推論強度を表示します。
- **Windows の Antigravity 検出と macOS サインイン対応：** ネイティブ TCP テーブル参照により Windows のローカルアカウント検出タイムアウトを修正し、macOS で Antigravity IDE 名のインストールでも Google サインインを認識するようにしました。
- **Codex Work モデル帰属とホームのヒートマップ：** ターンモデル情報が欠落しているローカル Codex Work 使用量をスレッド設定モデルへフォールバック帰属し、ウィンドウリサイズ時もホームのヒートマップが直近の週に留まるよう修正しました。
- **Tokscale 検出エラー耐性と狭い設定画面：** 保存済みツールが互換性チェックで拒否されても対応ツールの収集を継続し、狭い設定ウィンドウでもセクション見出しが読み切れるようにしました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.108.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-Setup-0.108.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.108.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.108.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.108.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.108.0/Token-Monitor-0.108.0-x86_64.AppImage)

</details>

</details>
