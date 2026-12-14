# English

## What's changed

<!-- app-update-notes:en:start -->
### Added

- **Redesigned Subscriptions** in the Widget and Dashboard. Manage and edit subscriptions by service, track plan changes and top-ups, customize service icons and colors, and name individual accounts.
- Open related sessions from **Dashboard** tool and model breakdowns, sort by cost, and explore workspace usage by tool, model, or device.
- Show **Claude Cowork** session titles and selected project folders in Sessions and Projects.
- Show **Edge Dock** on every connected display on macOS and Windows, with a saved position for each display.
- Open local **Antigravity** conversations from Sessions to see prompts, replies, and per-response token usage when available.
- Automatically collect **Antigravity ACP** usage from Orca profiles.
- Read **OpenCode Go** quota from the local OpenCode Console sign-in when no Go API key is detected.
- Use **Turkish lira (TRY)** for the display currency and for subscription prices.

### Changed

- With **Hub sync**, update the Hub or Cloudflare Worker and the apps that edit subscriptions before saving subscription changes. With **iCloud sync**, update the Macs that edit subscriptions.
- The app uses **Claude** as the display name for Claude Code and Claude Desktop usage.

### Improved

- **Dashboard Trends** keeps the chart and daily ledger layout when there is no usage.
- The **Cloudflare Worker** reuses unchanged usage pages and uses fewer writes against its daily allowance during incremental uploads.
- The local **Hub** updates only changed records with SQLite WAL and migrates existing history automatically. **iCloud sync** groups frequent updates and reuses unchanged pages.
- Smaller desktop downloads and installs.

### Fixed

- **OpenCode 2.x** uses the current Go API key after you sign in again.
- **Codex** sign-in completes as soon as the account is saved, and Session Detail skips repeated usage records.
- **Live Velocity** keeps an available secondary rate visible while sessions wait for output. The Widget also stays idle during the startup scan.
- **Dashboard** session details wrap long titles and show all subagents. Usage breakdowns preserve unclassified tokens from older history.
- **Edge Dock** returns to its saved display and opens cards without flashing the previous reading. On Windows, card switches are smoother and moving or resizing the dock no longer causes the reported crash.
- **Grok Build** reads quota from the unified CLI when the older request fails. **Qoder** keeps personal credits visible when there is no organization.
- The local **Antigravity** account stays selectable in Subscriptions after restarting Token Monitor, even while Antigravity is closed.
- The **Windows 10** Widget's Acrylic style no longer leaves dark corners.
- An offline device's last **quota** reading stays visible and is marked Stale when another device is signed out of the provider or has it disabled.
- **Oh My Pi** sessions show live token rates when request timing is available.
- The macOS desktop widget refreshes automatically when usage updates.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.119.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-Setup-0.119.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.119.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.119.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.119.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.119.0-x86_64.AppImage` then run it.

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

- 主窗口和仪表板采用**全新设计的订阅界面**，可按服务管理和编辑订阅、记录方案变更和充值、自定义服务图标和颜色，并为各个账户命名。
- 从**仪表板**的工具和模型用量明细打开相关会话，按费用排序，并按工具、模型或设备查看工作区用量。
- 在会话和项目中显示 **Claude Cowork** 的会话标题和所选项目文件夹。
- 在 macOS 和 Windows 上可让**侧边栏**显示在所有已连接的屏幕上，并记住每块屏幕上的位置。
- 从会话列表打开本地 **Antigravity** 对话，查看提示词、回复，以及可取得的逐条回复 Token 用量。
- 自动采集 Orca 配置中的 **Antigravity ACP** 用量。
- 未检测到 Go API 密钥时，通过本机已登录的 OpenCode Console 账户读取 **OpenCode Go** 额度。
- 显示货币和订阅价格支持**土耳其里拉（TRY）**。

### 变更

- 使用 **Hub 同步**时，请更新 Hub 或 Cloudflare Worker，以及用于编辑订阅的客户端，再保存订阅变更。使用 **iCloud 同步**时，请更新用于编辑订阅的 Mac。
- 应用统一以 **Claude** 显示 Claude Code 和 Claude Desktop 的用量。

### 改进

- 没有用量时，**仪表板趋势**仍保留图表和每日明细的布局。
- **Cloudflare Worker** 会复用未变更的用量页面，减少增量上传占用的每日写入额度。
- 本地 **Hub** 通过 SQLite WAL 只写入变更的记录，并自动迁移现有历史。**iCloud 同步**会合并频繁更新，并复用未变更的页面。
- 减小桌面版的下载和安装体积。

### 修复

- 重新登录后，**OpenCode 2.x** 会使用当前的 Go API 密钥。
- **Codex** 账户保存后会立即完成登录，会话详情也会跳过重复的用量记录。
- 会话等待输出时，**实时速率**会继续显示可用的次要速率读数。启动扫描期间，主窗口不会把历史用量计入实时速率。
- 仪表板的会话详情会换行显示长标题，并列出所有子代理。用量明细会保留旧历史中未分类的 Token。
- 侧边栏会回到上次使用的屏幕，打开卡片时不再闪现上一个读数。Windows 上切换卡片更流畅，并修复了移动或调整侧边栏大小时的崩溃。
- **Grok Build** 的旧接口请求失败时会从新版 CLI 读取额度。**Qoder** 没有组织时仍会显示个人额度。
- 即使 Antigravity 未运行，重启 Token Monitor 后仍可在订阅中选择本地 **Antigravity** 账户。
- 修复 **Windows 10** 主窗口使用亚克力材质时的黑角。
- 其他设备未登录或禁用同一服务时，离线设备上次读取的**额度**仍会显示，并标为“数据过期”。
- **Oh My Pi** 会话有请求耗时记录时，会显示实时 Token 速率。
- 用量更新后，macOS 桌面小组件会自动刷新。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.119.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-Setup-0.119.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.119.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.119.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.119.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.119.0-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.118.2...v0.119.0">v0.118.2...v0.119.0</a></summary>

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

- 主視窗與儀表板採用**全新設計的訂閱介面**，可按服務管理與編輯訂閱、記錄方案變更與儲值、自訂服務圖示與顏色，並為各個帳號命名。
- 從**儀表板**的工具與模型用量明細開啟相關會話，依費用排序，並依工具、模型或裝置查看工作區用量。
- 在會話和專案中顯示 **Claude Cowork** 的會話標題與所選專案資料夾。
- 在 macOS 與 Windows 上可讓**側邊欄**顯示在所有已連接的螢幕上，並記住每個螢幕上的位置。
- 從會話清單開啟本機 **Antigravity** 對話，查看提示詞、回覆，以及可取得的逐則回覆 Token 用量。
- 自動收集 Orca 設定檔中的 **Antigravity ACP** 用量。
- 未偵測到 Go API 金鑰時，可透過本機已登入的 OpenCode Console 帳號讀取 **OpenCode Go** 額度。
- 顯示貨幣與訂閱價格支援**土耳其里拉（TRY）**。

### 變更

- 使用 **Hub 同步**時，請更新 Hub 或 Cloudflare Worker，以及用來編輯訂閱的應用程式，再儲存訂閱變更。使用 **iCloud 同步**時，請更新用來編輯訂閱的 Mac。
- 應用程式統一以 **Claude** 顯示 Claude Code 和 Claude Desktop 的用量。

### 改進

- 沒有用量時，**儀表板趨勢**仍保留圖表及每日明細的版面。
- **Cloudflare Worker** 會重用未變更的用量頁面，減少增量上傳占用的每日寫入額度。
- 本機 **Hub** 透過 SQLite WAL 只寫入變更的紀錄，並自動遷移現有歷史。**iCloud 同步**會合併頻繁更新，並重用未變更的頁面。
- 縮小桌面版的下載與安裝大小。

### 修復

- 重新登入後，**OpenCode 2.x** 會使用目前的 Go API 金鑰。
- **Codex** 帳號儲存後會立即完成登入，會話詳情也會略過重複的用量紀錄。
- 會話等待輸出時，**即時速度**會繼續顯示可用的次要速率讀數。啟動掃描期間，主視窗不會將歷史用量計入即時速度。
- 儀表板的會話詳情會換行顯示長標題，並列出所有子代理。用量明細會保留舊歷史中未分類的 Token。
- 側邊欄會回到上次使用的螢幕，開啟卡片時不再閃現上一個讀數。Windows 上切換卡片更流暢，也修正了移動或調整側邊欄大小時的當機。
- **Grok Build** 的舊介面請求失敗時會從新版 CLI 讀取額度。**Qoder** 沒有組織時仍會顯示個人額度。
- 即使 Antigravity 未執行，重新啟動 Token Monitor 後仍可在訂閱中選擇本機 **Antigravity** 帳號。
- 修正 **Windows 10** 主視窗使用壓克力材質時的黑角。
- 其他裝置未登入或停用同一服務時，離線裝置上次讀取的**額度**仍會顯示，並標為「資料過期」。
- **Oh My Pi** 會話有請求耗時紀錄時，會顯示即時 Token 速率。
- 用量更新後，macOS 桌面小工具會自動重新整理。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.119.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-Setup-0.119.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.119.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.119.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가

- 위젯과 대시보드의 **구독 화면을 새롭게 디자인했습니다**. 서비스별로 구독을 관리하고 편집하며, 요금제 변경과 충전 내역을 기록하고 서비스 아이콘, 색상, 계정 이름을 설정할 수 있습니다.
- 대시보드의 도구·모델별 사용량에서 관련 세션을 열고, 비용순으로 정렬하거나 도구, 모델, 기기별로 작업 공간 사용량을 살펴볼 수 있습니다.
- 세션과 프로젝트에 **Claude Cowork**의 세션 제목과 선택한 프로젝트 폴더를 표시합니다.
- macOS와 Windows에서 연결된 모든 화면에 **가장자리 도크**를 표시하고 화면마다 위치를 따로 기억할 수 있습니다.
- 세션 목록에서 로컬 **Antigravity** 대화를 열어 프롬프트와 응답, 확인 가능한 응답별 토큰 사용량을 볼 수 있습니다.
- Orca 프로필의 **Antigravity ACP** 사용량을 자동으로 수집합니다.
- Go API 키가 감지되지 않으면 이 기기에 로그인된 OpenCode Console 계정에서 **OpenCode Go** 한도를 불러옵니다.
- 표시 통화와 구독 결제 통화에 **튀르키예 리라(TRY)**를 사용할 수 있습니다.

### 변경

- 구독 변경 사항을 저장하려면 **Hub 동기화**에 사용하는 Hub 또는 Cloudflare Worker와 구독을 편집하는 앱을 업데이트하세요. **iCloud 동기화**를 사용하는 경우 구독을 편집하는 Mac의 앱을 업데이트하세요.
- 앱에서 Claude Code와 Claude Desktop의 사용량을 모두 **Claude**라는 이름으로 표시합니다.

### 개선

- 사용량이 없어도 **대시보드의 추이** 화면은 차트와 일별 내역의 레이아웃을 유지합니다.
- Cloudflare Worker는 바뀌지 않은 사용량 페이지를 재사용해 증분 업로드의 일일 쓰기 한도 사용량을 줄입니다.
- 로컬 **Hub**는 SQLite WAL로 변경된 레코드만 쓰고 기존 기록을 자동으로 이전합니다. **iCloud 동기화**는 잦은 업데이트를 모아서 처리하고 바뀌지 않은 페이지를 재사용합니다.
- 데스크톱 앱의 다운로드 및 설치 크기를 줄였습니다.

### 수정

- 다시 로그인하면 **OpenCode 2.x**에서 현재 Go API 키를 사용합니다.
- **Codex** 계정을 저장하면 즉시 로그인이 완료되며, 세션 상세에서 중복 사용량 기록을 건너뜁니다.
- 세션이 출력을 기다리는 동안에도 **실시간 속도**에 사용 가능한 보조 속도를 표시합니다. 위젯은 시작 시 스캔한 이전 사용량을 실시간 속도에 포함하지 않습니다.
- 대시보드의 세션 상세에서 긴 제목이 줄바꿈되고 모든 하위 에이전트가 표시됩니다. 사용량 내역은 이전 기록의 미분류 토큰을 유지합니다.
- 가장자리 도크가 저장된 화면으로 돌아가고 카드를 열 때 이전 수치가 깜박이지 않습니다. Windows에서는 카드 전환이 더 매끄럽고 도크를 이동하거나 크기를 바꿀 때 발생하던 충돌을 수정했습니다.
- Grok Build는 이전 요청이 실패하면 통합 CLI에서 한도를 불러옵니다. **Qoder**는 조직이 없어도 개인 크레딧을 표시합니다.
- Antigravity가 닫혀 있어도 Token Monitor를 다시 시작한 뒤 구독에서 로컬 **Antigravity** 계정을 선택할 수 있습니다.
- **Windows 10** 위젯에 아크릴 효과를 적용할 때 나타나던 어두운 모서리를 수정했습니다.
- 다른 기기에서 같은 서비스에 로그인하지 않았거나 서비스를 꺼도, 오프라인 기기의 마지막 **한도** 값은 ‘오래된 데이터’로 표시됩니다.
- 요청 소요 시간이 기록된 **Oh My Pi** 세션에 실시간 토큰 속도를 표시합니다.
- 사용량이 업데이트되면 macOS 데스크톱 위젯이 자동으로 새로 고쳐집니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.119.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-Setup-0.119.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.119.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.119.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加

- ウィジェットとダッシュボードの**サブスクリプション画面を一新しました**。サービスごとにサブスクリプションを管理・編集し、プランの変更やチャージを記録できます。サービスのアイコンや色、アカウント名も設定できます。
- ダッシュボードのツール・モデル別の内訳から関連セッションを開き、費用順に並べ替えたり、ツール、モデル、端末ごとにワークスペースの使用量を確認したりできます。
- セッションとプロジェクトに **Claude Cowork** のセッション名と選択したプロジェクトフォルダを表示します。
- macOS と Windows で、接続中のすべてのディスプレイに **エッジドック** を表示し、ディスプレイごとに位置を保存できます。
- セッション一覧からローカルの **Antigravity** の会話を開き、プロンプト、応答、取得できる応答ごとのトークン使用量を確認できます。
- Orca のプロファイルから **Antigravity ACP** の使用量を自動で収集します。
- Go API キーが検出されない場合、この端末でログイン済みの OpenCode Console アカウントから **OpenCode Go** の利用枠を取得します。
- 表示通貨とサブスクリプションの料金に**トルコリラ（TRY）**を指定できます。

### 変更

- **Hub 同期** でサブスクリプションの変更を保存するには、Hub または Cloudflare Worker と、編集に使うアプリを更新してください。**iCloud 同期**では、編集に使う Mac のアプリを更新してください。
- アプリでは Claude Code と Claude Desktop の使用量を、いずれも **Claude** の名前で表示します。

### 改善

- 使用量がない場合も、**ダッシュボードのトレンド**ではグラフと日別明細のレイアウトを維持します。
- **Cloudflare Worker** は変更のない使用量ページを再利用し、差分アップロードの日次上限にカウントされる書き込みを減らします。
- ローカル **Hub** は SQLite WAL により変更されたレコードだけを書き込み、既存の履歴を自動移行します。**iCloud 同期**は頻繁な更新をまとめ、変更のないページを再利用します。
- デスクトップ版のダウンロードとインストールのサイズを縮小しました。

### 修正

- 再ログイン後、**OpenCode 2.x** で現在の Go API キーが使われます。
- **Codex** のアカウントを保存するとログインがすぐに完了し、セッション詳細では重複する使用量の記録を読み飛ばします。
- セッションが出力を待っている間も、取得できる場合は**ライブ速度**に補助レートを表示します。起動時のスキャンで読み取った過去の使用量は、ライブ速度に加算されません。
- ダッシュボードのセッション詳細で長いタイトルを折り返し、すべてのサブエージェントを表示します。使用量の内訳では、過去の履歴にある未分類のトークンを保持します。
- **エッジドック** が保存済みのディスプレイに戻り、カードを開いたときに前の数値が一瞬表示される問題を修正しました。Windows ではカード切り替えを滑らかにし、ドックの移動やサイズ変更時にクラッシュする問題を修正しました。
- **Grok Build** は従来のリクエストが失敗したときに統合 CLI から利用枠を読み取ります。**Qoder** は組織に所属していない場合も個人クレジットを表示します。
- Antigravity を閉じていても、Token Monitor の再起動後にサブスクリプションでローカルの **Antigravity** アカウントを選べます。
- **Windows 10** のウィジェットでアクリルを使用した際に角が暗くなる問題を修正しました。
- 別の端末で同じサービスにログインしていないか無効にしている場合も、オフライン端末の最後の**利用枠**に「データが古い」と表示します。
- リクエストの所要時間が記録された **Oh My Pi** セッションに、リアルタイムのトークン速度を表示します。
- 使用量が更新されると、macOS のデスクトップウィジェットも自動で更新されます。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.119.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-Setup-0.119.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.119.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.119.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.119.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.119.0/Token-Monitor-0.119.0-x86_64.AppImage)

</details>

</details>
