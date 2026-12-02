# English

## What's changed

<!-- app-update-notes:en:start -->
### Changed
- **Usage refresh:** Ordinary refreshes focus on today's usage. After importing or correcting older records, use **Settings → Collection → Full scan** to rescan them.
- **Trend collection:** The collection switch and scan interval have moved to **Settings → Collection**. Turning collection back on keeps your saved Trends visibility preference.

### Improved
- **Antigravity startup:** Cached usage appears while Antigravity syncs in the background. Newly imported records are counted once the sync completes.
- **Home activity heatmap:** Home updates faster when activity totals stay the same.
- **Running session indicators:** The spinning rings in Home and Dashboard use less CPU and GPU on high-refresh displays.
- **Loading indicators:** Refresh and account-check animations use less CPU and GPU while requests are pending.
- **Additional sync:** See what syncs automatically, how many optional selections are on, and why syncing is paused when the Hub is unreachable.

### Fixed
- **Session-title sharing:** On Hubs that support scoped cleanup, pending title removal at a previous Hub no longer locks the current Hub's sharing switch.
- **Model and pricing sync:** Restarting while session-title removal is pending no longer clears model alias or custom pricing selections for the same Hub.
- **Goose usage:** Dated calls in resumed sessions count on the day they ran. Existing History archives retain their recorded totals.
- **WorkBuddy China sign-in:** Fixed an error that could prevent the browser sign-in page from opening.
- **Staggered Live Flow:** Active workspaces on the same device pulse at different times, with each workspace and its links moving together.
- **Codex session details:** Fixed missing transcripts for sessions collected from additional Codex homes.
- **Bailian CLI quota:** Background quota reads respect the CLI's telemetry settings and preserve an explicit `DO_NOT_TRACK` value, avoiding a crash caused by the previous forced opt-out.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.109.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-Setup-0.109.1.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.109.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.109.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.109.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.109.1-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.109.1-x86_64.AppImage` then run it.

### Other notes

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale is bundled with this app and updated through Token Monitor releases. See **Settings → General → Advanced → Tokscale** for the version and fork build identifier. Tokscale is MIT, open-source: https://github.com/junhoyeo/tokscale

</details>

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 变更
- **用量刷新：** 普通刷新优先扫描今天的用量。导入或修正旧记录后，可前往「设置 → 采集 → 完整扫描」重新扫描。
- **趋势采集：** 采集开关和扫描间隔移至「设置 → 采集」。重新开启采集时，会保留之前保存的趋势显示设置。

### 改进
- **Antigravity 启动：** 启动时先显示缓存中的用量，后台同步完成后再计入新导入的记录。
- **主页活动热力图：** 活动总量未变时，主页更新更快。
- **运行中的会话指示：** 在高刷新率屏幕上，主页和仪表盘的旋转圆环占用更少的 CPU 和 GPU 资源。
- **加载指示：** 刷新或检查账号时，等待动画占用更少的 CPU 和 GPU 资源。
- **额外同步：** 可查看自动同步的内容和已开启的选项数，Hub 无法连接时也会显示暂停原因。

### 修复
- **会话标题共享：** 当 Hub 支持按连接清理时，旧 Hub 尚未移除标题也不会锁住当前 Hub 的共享开关。
- **模型与价格同步：** 等待移除会话标题时重启，会保留当前 Hub 的模型别名和自定义价格同步选项。
- **Goose 用量：** 恢复会话后，有日期的调用按实际发生日计入用量。已有历史归档保留原记录。
- **WorkBuddy 中国版登录：** 修复浏览器可能无法打开登录页面的问题。
- **实时流向：** 选择「错开」后，同一设备上的活跃工作区会错开播放动画，每个工作区与其连线保持同步。
- **Codex 会话详情：** 修复额外 Codex 主目录里的会话可能找不到对话记录的问题。
- **Bailian CLI 额度：** 后台读取额度时遵循 CLI 的遥测设置，保留显式设置的 `DO_NOT_TRACK`，避免因强制关闭遥测而导致 CLI 崩溃。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.109.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-Setup-0.109.1.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.109.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.109.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.109.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.109.1-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.109.1-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.109.0...v0.109.1">v0.109.0...v0.109.1</a></summary>

<!-- github-generated-release-notes -->

</details>

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 變更
- **用量重新整理：** 一般重新整理會優先掃描今天的用量。匯入或修正舊紀錄後，可到「設定 → 採集 → 完整掃描」重新掃描。
- **趨勢採集：** 採集開關和掃描間隔移至「設定 → 採集」。重新開啟採集後，會保留原先的趨勢顯示設定。

### 改進
- **Antigravity 啟動：** 啟動時先顯示快取中的用量，等背景同步完成再計入新匯入的紀錄。
- **首頁活動熱圖：** 活動總量沒有變動時，首頁更新更快。
- **執行中的會話指示：** 在高更新率螢幕上，首頁和儀表板的旋轉圓環使用較少 CPU 和 GPU 資源。
- **載入指示：** 重新整理或檢查帳號時，等候動畫使用較少 CPU 和 GPU 資源。
- **額外同步：** 可查看自動同步的內容和已開啟的選項數量。連不上 Hub 時，也會顯示暫停原因。

### 修復
- **會話標題分享：** 若 Hub 支援按連線清理，舊 Hub 尚未移除標題時，仍可切換目前 Hub 的分享開關。
- **模型與價格同步：** 等候移除會話標題時重新啟動，會保留同一 Hub 的模型別名與自訂價格同步選項。
- **Goose 用量：** 恢復會話後，有日期的呼叫按實際發生日期計入用量。既有的歷史封存保留原紀錄。
- **WorkBuddy 中國版登入：** 修復瀏覽器可能無法開啟登入頁面的問題。
- **即時流向：** 選擇「錯開」後，同一裝置上的活躍工作區會在不同時間播放動畫，各工作區與自己的連線同步。
- **Codex 會話詳情：** 修復額外 Codex 主目錄中的會話可能無法開啟對話紀錄的問題。
- **Bailian CLI 額度：** 背景讀取額度時會遵循 CLI 的遙測設定，保留明確設定的 `DO_NOT_TRACK`，避免因強制關閉遙測而導致 CLI 當機。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.109.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-Setup-0.109.1.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.109.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.109.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.109.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 변경
- **사용량 새로 고침:** 일반 새로 고침은 오늘 사용량을 우선 스캔합니다. 이전 기록을 가져오거나 수정한 뒤에는 **설정 → 수집 → 전체 스캔**에서 다시 스캔할 수 있습니다.
- **추이 수집:** 수집 스위치와 스캔 간격을 **설정 → 수집**으로 옮겼습니다. 수집을 다시 켜도 저장된 추이 표시 설정이 유지됩니다.

### 개선
- **Antigravity 시작:** 시작 시 캐시에 있는 사용량부터 표시하고, 백그라운드 동기화가 끝나면 새로 가져온 기록을 반영합니다.
- **홈 활동 히트맵:** 활동 합계가 바뀌지 않았을 때 홈이 더 빠르게 갱신됩니다.
- **실행 중인 세션 표시:** 주사율이 높은 화면에서 홈과 대시보드의 회전 링이 CPU와 GPU 자원을 덜 사용합니다.
- **로딩 표시:** 새로 고침이나 계정 확인을 기다리는 동안 애니메이션이 CPU와 GPU 자원을 덜 사용합니다.
- **추가 동기화:** 자동으로 동기화하는 항목과 켜진 옵션 수를 확인할 수 있습니다. Hub에 연결할 수 없으면 일시 중지 이유도 표시합니다.

### 수정
- **세션 제목 공유:** Hub가 연결별 정리를 지원하면 이전 Hub에서 제목 삭제를 기다리는 동안에도 현재 Hub의 공유 스위치를 사용할 수 있습니다.
- **모델 및 가격 동기화:** 제목 삭제가 진행 중일 때 앱을 다시 시작해도 같은 Hub의 모델 별칭 및 사용자 지정 가격 동기화 설정이 유지됩니다.
- **Goose 사용량:** 재개한 세션의 날짜가 있는 호출은 실제로 실행된 날에 집계합니다. 기존 기록 아카이브는 그대로 유지됩니다.
- **WorkBuddy 중국판 로그인:** 브라우저에서 로그인 페이지가 열리지 않을 수 있는 문제를 수정했습니다.
- **실시간 흐름:** ‘교차’를 선택하면 같은 기기의 활성 작업 공간이 서로 다른 타이밍으로 움직이고, 각 작업 공간의 연결선은 해당 작업 공간과 함께 움직입니다.
- **Codex 세션 상세 정보:** 추가 Codex 홈에 저장된 세션의 대화 기록을 찾지 못할 수 있는 문제를 수정했습니다.
- **Bailian CLI 한도:** 백그라운드 한도 조회에 CLI의 원격 측정 설정을 적용하고 명시적으로 설정한 `DO_NOT_TRACK`을 유지합니다. 원격 측정을 강제로 끌 때 발생하던 CLI 충돌을 방지합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.109.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-Setup-0.109.1.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.109.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.109.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.109.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 変更
- **使用量の更新:** 通常の更新では、今日の使用量を優先してスキャンします。過去の記録を取り込んだり修正したりした後は、**設定 → 収集 → 全件スキャン**で再スキャンできます。
- **トレンドの収集:** 収集スイッチとスキャン間隔を**設定 → 収集**に移動しました。収集を再開しても、保存済みのトレンド表示設定が維持されます。

### 改善
- **Antigravity 起動時の表示:** キャッシュ済みの使用量を先に表示し、バックグラウンド同期の完了後に新しく取り込んだ記録を反映します。
- **ホームのアクティビティヒートマップ:** アクティビティの集計値に変化がないとき、ホームの更新が速くなりました。
- **実行中のセッション表示:** 高リフレッシュレートの画面で、ホームとダッシュボードの回転リングによる CPU と GPU の負荷を減らしました。
- **読み込み表示:** 更新やアカウント確認の待機中に、アニメーションが使う CPU と GPU の負荷を減らしました。
- **追加の同期:** 自動で同期される項目と、オンにしたオプションの数を確認できます。Hub に接続できないときは一時停止の理由も表示します。

### 修正
- **セッションタイトルの共有:** Hub が接続ごとの削除に対応していれば、以前の Hub でタイトルの削除を待っている間も現在の Hub の共有スイッチを操作できます。
- **モデルと料金の同期:** タイトルの削除待ちに再起動しても、同じ Hub のモデルの別名とカスタム料金の同期設定が維持されます。
- **Goose の使用量:** 再開したセッションの日時付きの呼び出しは、実際に行われた日に集計されます。既存の履歴アーカイブには保存済みの集計値が残ります。
- **WorkBuddy 中国版へのログイン:** ブラウザーでログインページが開かないことがある問題を修正しました。
- **ライブフロー:** 「時間差」を選ぶと、同じデバイスのアクティブなワークスペースが異なるタイミングで動きます。各ワークスペースとその接続線は一緒に動きます。
- **Codex のセッション詳細:** 追加の Codex ホームから収集したセッションで、会話ログが見つからないことがある問題を修正しました。
- **Bailian CLI の利用枠:** バックグラウンドで利用枠を取得する際に CLI のテレメトリー設定を使い、明示された `DO_NOT_TRACK` を維持します。テレメトリーを強制的に無効にしたときに起きる CLI のクラッシュを回避します。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.109.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-Setup-0.109.1.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.109.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.109.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.109.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.1/Token-Monitor-0.109.1-x86_64.AppImage)

</details>

</details>
