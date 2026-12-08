# English

## What's changed

<!-- app-update-notes:en:start -->
### Added
- In Dashboard **Trends**, select one or more tools or models to filter the chart and daily breakdown.
- In Dashboard settings, group the **usage bar** by AI tool or token type. The overview shows input, cache reads, cache writes, and output separately.
- **Codex** shows the available top-up credit balance when reported by the account. Hide the Credits row under **Visible usage items**.
- Session counts appear next to tool names in the **Dashboard** breakdown when session data is complete. Live Neural Flow shows run counts for automated groups.

### Improved
- Opening the **Dashboard** shows the current live rate and up to five minutes of recent history.
- **ERNIE** models show their own icon and color in desktop usage views and the macOS Widget.
- **Live Velocity** shows how many sessions are running and indicates when they are awaiting output. Hover over a model running on multiple devices to see the rate for each device.
- **Live Neural Flow** cards slide into place when reordered, and their links follow the movement.
- Slim **floating scrollbars** in desktop menus, popovers, and lists fade when idle and leave more room for content.
- **Usage updates** process retained session history faster when large local archives are present.

### Fixed
- **Headless agents** sync daily session and project usage to Hubs that support daily breakdowns.
- Long plan names in **Edge Dock** no longer clip quota bars or remaining percentages.
- Hovering over the **Codex reset forecast** in Limits or Edge Dock no longer opens quota history.
- **Codex** reasoning effort stays up to date when a session log is replaced on Windows.
- **Antigravity** shows an empty five-hour quota meter in Limits and Edge Dock when the weekly cap blocks that allowance.
- **Antigravity 2.38** continues syncing usage from available sessions when a past session is missing.
- **Antigravity** usage collection on Windows starts helper processes without opening console windows.
- **Devin Desktop** cache reads are capped at the reported input tokens. Desktop records containing only cache data no longer replace CLI usage.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.117.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-Setup-0.117.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.117.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.117.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.117.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.117.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.117.0-x86_64.AppImage` then run it.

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
- 在仪表板的**趋势**中，可选择一个或多个工具或模型，筛选图表和每日明细。
- 仪表板设置支持按 AI 工具或 Token 类型对**用量条**分段。总览会分别显示输入、缓存读取、缓存写入和输出。
- **Codex** 账户提供加购点数余额时会显示该余额。可在**可见用量项目**中隐藏 Credits。
- 会话数据完整时，**仪表板**的工具用量明细会在工具名称旁显示会话数。实时流向拓扑会显示自动运行分组的运行次数。

### 改进
- 打开**仪表板**即可看到当前实时速率，以及过去五分钟内已有的记录。
- **ERNIE** 模型在桌面版用量视图和 macOS 小组件中显示专属图标与配色。
- 仪表板的**实时速率**显示正在运行的会话数，并提示是否正在等待输出。将鼠标悬停在跨设备运行的模型上，可查看各设备的速率。
- 仪表板的**实时流向拓扑**卡片在重新排序时平滑移动，连线随卡片一起移动。
- 桌面菜单、弹出面板和列表采用更细的**浮动滚动条**，不操作时会淡出，为内容留出更多空间。
- 本地保留大量历史记录时，**用量更新**能更快地处理已归档的会话。

### 修复
- **无界面 Agent** 会将每日会话和项目用量同步到支持每日明细的 Hub。
- 套餐名称较长时，**侧边栏**的额度条和剩余百分比不再被裁切。
- 在额度页面或侧边栏将鼠标悬停在 **Codex 重置预测**上时，不再打开额度历史。
- Windows 上替换 **Codex** 会话日志后，推理强度可正常更新。
- **Antigravity** 的每周额度用尽并阻止使用 5 小时额度时，额度页面和侧边栏会显示空的 5 小时额度条。
- **Antigravity 2.38** 缺少历史会话时，仍可继续同步其他会话的用量。
- Windows 上采集 **Antigravity** 用量时，辅助进程不再打开控制台窗口。
- **Devin Desktop** 的缓存读取量不会超过报告的输入 Token。仅含缓存的桌面用量记录也不再覆盖 CLI 用量。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.117.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-Setup-0.117.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.117.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.117.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.117.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.117.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.117.0-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.116.0...v0.117.0">v0.116.0...v0.117.0</a></summary>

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
- 在儀表板的**趨勢**中，可選取一或多個工具或模型，篩選圖表與每日明細。
- 儀表板設定支援按 AI 工具或 Token 類型將**用量條**分段。總覽會分別顯示輸入、快取讀取、快取寫入與輸出。
- **Codex** 帳號有回報加購點數餘額時會顯示該餘額，可在**可見用量項目**中隱藏 Credits。
- 會話資料完整時，**儀表板**的工具用量明細會在工具名稱旁顯示會話數。即時流向拓撲會顯示自動執行群組的執行次數。

### 改進
- 開啟**儀表板**時，即可看到目前的即時速度，以及過去五分鐘內已有的紀錄。
- **ERNIE** 模型在桌面版用量畫面與 macOS 小工具中顯示專屬圖示與配色。
- 儀表板的**即時速度**會顯示執行中的會話數，並提示是否正在等待輸出。將游標移到跨裝置執行的模型上，即可查看各裝置的速度。
- 儀表板的**即時流向拓撲**卡片在重新排序時會平順移動，連線也會跟著卡片移動。
- 桌面選單、彈出面板和清單採用較細的**浮動捲軸**，閒置時會淡出，為內容留出更多空間。
- 本機保留大量歷史紀錄時，**用量更新**能更快處理已封存的會話。

### 修復
- **無介面 Agent** 會將每日工作階段與專案用量同步至支援每日明細的 Hub。
- 方案名稱較長時，**側邊欄**的額度條與剩餘百分比不再被裁切。
- 在額度頁面或側邊欄將游標移到 Codex 的**重置預測**上時，不再開啟額度歷史。
- Windows 上替換 **Codex** 會話記錄後，推理強度會正常更新。
- **Antigravity** 的每週額度用盡並停用 5 小時額度時，額度頁面和側邊欄會顯示空的 5 小時額度條。
- **Antigravity 2.38** 缺少歷史會話時，仍可繼續同步其他會話的用量。
- Windows 上收集 **Antigravity** 用量時，輔助程序不再開啟主控台視窗。
- **Devin Desktop** 的快取讀取量不會超過回報的輸入 Token。只有快取資料的桌面用量紀錄也不再覆蓋 CLI 用量。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.117.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-Setup-0.117.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.117.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.117.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.117.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가
- 대시보드 **추이**에서 도구나 모델을 하나 이상 선택해 차트와 일별 내역을 필터링할 수 있습니다.
- 대시보드 설정에서 **사용량 막대**를 AI 도구 또는 토큰 유형별로 분류할 수 있습니다. 개요에는 입력, 캐시 읽기, 캐시 쓰기, 출력이 각각 표시됩니다.
- **Codex** 계정에서 제공하는 충전 크레딧 잔액을 표시합니다. **표시할 사용량 항목**에서 Credits를 숨길 수 있습니다.
- 세션 데이터가 완전할 때 **대시보드**의 도구별 사용량 내역에서 도구 이름 옆에 세션 수가 표시됩니다. 실시간 플로우에는 자동 실행 그룹의 실행 횟수가 표시됩니다.

### 개선
- 대시보드를 열면 현재 **실시간 속도**와 최근 5분 이내의 기록이 바로 표시됩니다.
- 데스크톱 사용량 화면과 macOS 위젯에 **ERNIE** 모델 전용 아이콘과 색상이 표시됩니다.
- 대시보드의 **실시간 속도**에 실행 중인 세션 수와 출력 대기 상태가 표시됩니다. 여러 기기에서 실행 중인 모델에 마우스를 올리면 기기별 속도를 확인할 수 있습니다.
- **실시간 플로우** 카드가 재정렬될 때 부드럽게 이동하고 연결선도 함께 움직입니다.
- 데스크톱 메뉴, 팝오버, 목록에 얇은 **플로팅 스크롤바**를 적용했습니다. 사용하지 않을 때는 서서히 사라져 콘텐츠 공간이 넓어집니다.
- 로컬에 보관한 세션이 많을 때도 **사용량 갱신** 중 보관된 기록을 더 빠르게 처리합니다.

### 수정
- 헤드리스 에이전트에서 **일별 세션 및 프로젝트 사용량**을 일별 내역을 지원하는 Hub에 동기화합니다.
- 요금제 이름이 길어도 **가장자리 도크**의 한도 막대와 남은 비율이 잘리지 않습니다.
- 한도 화면이나 가장자리 도크에서 Codex의 **리셋 예측**에 마우스를 올려도 한도 기록이 열리지 않습니다.
- Windows에서 **Codex** 세션 로그가 교체된 뒤에도 추론 강도가 정상적으로 갱신됩니다.
- **Antigravity** 주간 한도 소진으로 5시간 한도를 쓸 수 없으면 한도 화면과 가장자리 도크에서 5시간 한도 막대가 비어 있는 상태로 표시됩니다.
- 이전 세션을 찾을 수 없는 경우에도 **Antigravity 2.38**의 다른 세션 사용량은 계속 동기화됩니다.
- Windows에서 **Antigravity** 사용량을 수집할 때 보조 프로세스가 콘솔 창을 띄우지 않습니다.
- 보고된 입력 토큰 수를 기준으로 **Devin Desktop**의 캐시 읽기 토큰 수를 제한합니다. 캐시 데이터만 있는 데스크톱 기록도 CLI 사용량을 덮어쓰지 않습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.117.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-Setup-0.117.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.117.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.117.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.117.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加
- ダッシュボードの**トレンド**でツールやモデルを選び、グラフと日別の内訳を絞り込めます。複数選択にも対応しています。
- ダッシュボード設定で、**使用量バー**を AI ツール別またはトークンの種類別に表示できます。概要には入力、キャッシュ読み取り、キャッシュ書き込み、出力が個別に表示されます。
- **Codex** アカウントから取得できる追加購入クレジットの残高を表示します。**表示する使用量項目**で Credits を非表示にできます。
- セッションデータがそろっている場合、**ダッシュボード**のツール別内訳でツール名の横にセッション数を表示します。ライブトポロジーでは自動実行グループの実行回数を確認できます。

### 改善
- ダッシュボードを開くと、現在の**リアルタイム速度**と直近 5 分以内の履歴がすぐに表示されます。
- デスクトップ版の使用量画面と macOS ウィジェットで、**ERNIE** モデルに専用のアイコンと色が表示されます。
- ダッシュボードの**ライブ速度**に実行中のセッション数と出力待ちの状態を表示します。複数のデバイスで動作しているモデルにカーソルを合わせると、デバイスごとの速度を確認できます。
- ダッシュボードの**ライブトポロジー**で並び順が変わると、カードが滑らかに移動し、接続線も追従します。
- デスクトップ版のメニュー、ポップオーバー、一覧に細い**フローティングスクロールバー**を採用しました。操作していない間は徐々に消え、内容を表示するスペースが広がります。
- ローカルに多数のセッションを保存している場合、**使用量の更新**時に保存済みの履歴をより速く処理します。

### 修正
- 日別の内訳に対応する Hub に、ヘッドレスエージェントから**セッションとプロジェクトの日別使用量**が同期されます。
- プラン名が長いと**エッジドック**の上限バーや残りの割合が見切れる問題を修正しました。
- AI ツール制限やエッジドックで **Codex のリセット予測**にカーソルを合わせても、上限の履歴が開かなくなりました。
- Windows で **Codex** のセッションログが置き換わった後も、推論強度が正しく更新されます。
- **Antigravity** の週次上限に達して 5 時間枠が使えない場合、上限画面とエッジドックで 5 時間枠のバーを空の状態で表示します。
- **Antigravity 2.38** で過去のセッションが見つからない場合も、ほかのセッションの使用量を引き続き同期します。
- Windows で **Antigravity** の使用量を収集する際に、補助プロセスのコンソールウィンドウが開かなくなりました。
- **Devin Desktop** のキャッシュ読み取りトークン数が、報告された入力トークン数を超えなくなりました。キャッシュ情報だけのデスクトップ記録で CLI の使用量が上書きされる問題も修正しました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.117.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-Setup-0.117.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.117.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.117.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.117.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.0/Token-Monitor-0.117.0-x86_64.AppImage)

</details>

</details>
