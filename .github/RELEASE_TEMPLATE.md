# English

## What's changed

<!-- app-update-notes:en:start -->
### Added
- **Follow-system appearance:** Automatically follow system light or dark appearance across desktop windows and surfaces, while keeping independent saved custom palettes for light and dark modes.
- **Model search filter:** Filter the Models breakdown by name in the widget and Dashboard while keeping the selected period headline token and cost totals unchanged.
- **Codex settings account switcher:** Switch the active local Codex account directly from Codex limit settings alongside the Limits page.

### Changed
- **Neutral Light and Dark themes:** Replace Porcelain and Obsidian with hue-free Light and Dark presets inside a unified theme picker row, default new installs to glass depth 0 with lower opacity, and preserve saved palettes.

### Improved
- **Widget shell and bubble performance:** Drop the transparent window shell backdrop blur on the widget and collapsed bubble to reduce frame-by-frame Chromium compositor work during animations.
- **Today-only History refreshes:** Query only the current local day during routine History scans while retaining earlier days from startup, day-rollover, six-hour, and manual full reconciliations.
- **Session completion ring:** Replace the legacy spinner with a compositor-driven open ring that closes into a check mark when a turn finishes and freezes cleanly under reduced motion.

### Fixed
- **Mistral Vibe 3.x tracking:** Update bundled Tokscale support to read unified Mistral Vibe 3.x sessions, including cached input, while keeping legacy session tracking intact.
- **New API spend timeout:** Raise the New API spend request deadline from 3 seconds to 10 seconds so slower connections still show Today, Week, and Month independently.
- **Edge Dock spend popup:** Display overflowing Third-party APIs spend details in a popup so long breakdowns are not clipped by the Edge Dock card.
- **Live Flow multi-tool links:** Color Live Flow device-to-workspace links and pulses with every active tool instead of only the primary one, and normalize Pi's vendor hex color.
- **Claude turn boundary detection:** Prevent local slash commands and user-interrupted turns from leaving Claude sessions stuck as running.
- **GitHub Copilot sign-in device code:** Keep the GitHub device verification code visible, selectable, and copyable while awaiting authorization even after manual credential errors.
- **Edge Dock failing quota rows:** Keep failing quota provider rows and account statuses visible in Edge Dock instead of collapsing to a bare unavailable note.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.109.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-Setup-0.109.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.109.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.109.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.109.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.109.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.109.0-x86_64.AppImage` then run it.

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
- **外观跟随系统：** 支持在桌面窗口与界面中自动跟随系统浅色或深色外观，并为浅色与深色模式分别保存独立自定义配色。
- **模型名称搜索筛选：** 在小组件与使用仪表板的模型分布中支持按名称不区分大小写筛选，同时保持顶部周期总 Token 与总费用统计不变。
- **Codex 设置内切换账号：** 可直接在 Codex 额度设置中切换当前本机使用的启用账号，无需每次前往额度页菜单操作。

### 变更
- **中性浅色与深色主题：** 将原有 Porcelain 与 Obsidian 替换为无偏色的「浅色」与「深色」预设并合并至单行主题选择器，新安装默认采用玻璃深度 0 与更低透明度，同时保留既有自定义配色。

### 改进
- **小组件与悬浮气泡动画性能：** 移除小组件外层与折叠气泡的背景模糊滤镜，避免每帧动画触发整个透明窗口的 Chromium 重绘。
- **仅刷当日的历史增量更新：** 常规历史刷新仅查询本地当日记录，保留启动、跨日、六小时定期及手动全量对账的往日结果，并集成 Tokscale Codex 日期索引优化。
- **会话状态闭环圆环：** 将会话状态图标升级为合成器驱动的旋转圆环，本轮结束时平滑闭合为对勾，并在减弱动态效果模式下静止显示。

### 修复
- **Mistral Vibe 3.x 用量统计：** 更新内置 Tokscale 以识别 Mistral Vibe 3.x 统一会话（含缓存输入），同时保留旧版会话兼容。
- **New API 消费请求超时：** 将 New API 每个周期消费请求的超时上限从 3 秒放宽至 10 秒，让较慢连接也能独立加载今日、本周与本月数据。
- **Edge Dock 第三方消费浮窗：** 当第三方 API 消费明细超出卡片高度时改以浮窗完整展示，避免在 Edge Dock 内被裁切。
- **实时流向多工具连线染色：** 实时流向设备到工作区的连线与脉冲会按工作区边框顺序展示所有活跃工具色彩，并规范 Pi 厂商十六进制色值。
- **Claude 本地命令与中断收口：** 本地斜杠命令及用户主动中断回合不再导致 Claude 会话持续滞留为运行中状态。
- **GitHub Copilot 登录设备码保留：** 等待授权期间即使存在手动输入 Token 的报错，仍保持 GitHub 设备验证码可见、可选中且可复制。
- **Edge Dock 失败厂商行展示：** 当某个限额厂商暂无账号上报数据时，在侧边栏保留厂商图标、名称与各账号失败原因，不再退化为单调的不可用提示。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.109.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-Setup-0.109.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.109.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.109.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.109.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.109.0-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.109.0-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.108.0...v0.109.0">v0.108.0...v0.109.0</a></summary>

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
- **外觀跟隨系統：** 支援在桌面視窗與介面中自動跟隨系統淺色或深色外觀，並為淺色與深色模式分別儲存獨立自訂配色。
- **模型名稱搜尋篩選：** 在小工具與使用儀表板的模型分布中支援依名稱不分大小寫篩選，同時維持頂部週期總 Token 與總費用統計不變。
- **Codex 設定內切換帳號：** 可直接在 Codex 額度設定中切換目前本機使用的啟用帳號，無須每次前往額度頁選單操作。

### 變更
- **中性淺色與深色主題：** 將原有 Porcelain 與 Obsidian 替換為無偏色的「淺色」與「深色」預設並合併至單行主題選擇器，新安裝預設採用玻璃深度 0 與較低透明度，同時保留既有自訂配色。

### 改進
- **小工具與懸浮氣泡動畫效能：** 移除小工具外層與摺疊氣泡的背景模糊濾鏡，避免每影格動畫觸發整個透明視窗的 Chromium 重繪。
- **僅刷當日的歷史增量更新：** 例行歷史重新整理僅查詢本機當日記錄，保留啟動、跨日、六小時定期與手動完整對帳的過往結果，並整合 Tokscale Codex 日期索引最佳化。
- **會話狀態閉合圓環：** 將會話狀態圖示升級為合成器驅動的旋轉圓環，本輪結束時平滑閉合為打勾符號，並在減少動態效果模式下靜止顯示。

### 修復
- **Mistral Vibe 3.x 用量統計：** 更新內建 Tokscale 以讀取 Mistral Vibe 3.x 統一會話（含快取輸入），同時保留舊版會話相容。
- **New API 消費請求逾時：** 將 New API 每個週期消費請求的逾時上限從 3 秒放寬至 10 秒，讓較慢連線也能獨立載入今日、本週與本月資料。
- **Edge Dock 第三方消費浮窗：** 當第三方 API 消費明細超出卡片高度時改以浮窗完整顯示，避免在 Edge Dock 內被裁切。
- **即時流向多工具連線染色：** 即時流向裝置到工作區的連線與脈衝會依工作區邊框順序顯示所有活躍工具色彩，並規範 Pi 廠商十六進位色值。
- **Claude 本機命令與中斷收斂：** 本機斜線命令及使用者主動中斷回合不再導致 Claude 會話持續停留在執行中狀態。
- **GitHub Copilot 登入裝置碼保留：** 等待授權期間即使出現手動輸入 Token 的錯誤，仍保持 GitHub 裝置驗證碼可見、可選取且可複製。
- **Edge Dock 失敗廠商列顯示：** 當某個限額廠商尚無帳號回報資料時，在側邊欄保留廠商圖示、名稱與各帳號失敗原因，不再退化為單純的不可用提示。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.109.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-Setup-0.109.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.109.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.109.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.109.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가
- **시스템 색상 자동 추적:** 데스크톱 창과 화면이 시스템 라이트·다크 모드를 자동으로 따르며, 라이트·다크 모드별 사용자 지정 색상을 별도로 저장합니다.
- **모델 이름 검색 필터:** 위젯과 대시보드의 모델 내역에서 대소문자 구분 없이 이름별 검색 필터를 지원하며 선택한 기간의 총 토큰과 비용 합계는 그대로 유지합니다.
- **Codex 설정 내 계정 전환:** 한도 페이지를 열지 않고도 Codex 한도 설정에서 이 기기가 사용하는 활성 로컬 계정을 바로 전환할 수 있습니다.

### 변경
- **중립 라이트·다크 테마:** Porcelain과 Obsidian을 색조가 없는 라이트·다크 테마로 교체해 한 줄 테마 선택기에 통합했으며, 새 설치는 유리 깊이 0과 낮은 불투명도를 기본값으로 사용하고 기존 저장 색상은 유지합니다.

### 개선
- **위젯 셸 및 버블 애니메이션 성능:** 위젯 셸과 접힌 버블의 배경 흐림 효과를 제거해 애니메이션 프레임마다 Chromium 전체 창을 다시 그리는 부하를 줄였습니다.
- **오늘 기록 중심 증분 새로고침:** 일반 기록 새로고침은 로컬 오늘 데이터만 조회해 시작·일 변경·6시간 주기·수동 전체 대조에서 확보한 과거 일자를 보존하며, Tokscale Codex 날짜 인덱스 최적화를 포함합니다.
- **세션 완료 닫힘 링:** 기존 회전 스피너를 합성기 기반 열린 링으로 교체해 턴 종료 시 체크 표시로 닫히며 동작 줄이기 설정에서는 정지 상태로 표시합니다.

### 수정
- **Mistral Vibe 3.x 사용량 추적:** 내장 Tokscale을 업데이트해 캐시 입력을 포함한 Mistral Vibe 3.x 통합 세션 사용량을 읽고 기존 세션 호환성도 유지합니다.
- **New API 지출 요청 시간 제한 완화:** New API 기간별 지출 요청 제한 시간을 3초에서 10초로 늘려 느린 연결에서도 오늘·이번 주·이번 달을 독립적으로 표시합니다.
- **Edge Dock 서드파티 지출 팝업:** 서드파티 API 지출 상세가 Edge Dock 카드 높이를 넘으면 팝업으로 전체 내용을 표시해 잘림을 방지합니다.
- **실시간 흐름 다중 도구 링크 색상:** 실시간 흐름의 기기-워크스페이스 링크와 펄스에 작업공간 테두리 순서대로 모든 활성 도구 색상을 반영하고 Pi 브랜드 hex 색상을 정규화했습니다.
- **Claude 로컬 명령 및 중단 상태 정리:** 로컬 슬래시 명령이나 사용자 중단으로 끝난 턴이 Claude 세션을 실행 중 상태로 남기지 않도록 수정했습니다.
- **GitHub Copilot 로그인 기기 코드 유지:** 수동 토큰 입력 오류가 있어도 인증 대기 중 GitHub 기기 코드를 계속 보고 선택·복사할 수 있게 유지합니다.
- **Edge Dock 실패 제공업체 행 표시:** 보고 계정이 없는 한도 제공업체도 사이드 레일에 아이콘, 이름, 계정 실패 상태를 그대로 표시하고 알리바바 실패 행 상태를 유지합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.109.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-Setup-0.109.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.109.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.109.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.109.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加
- **システム外観への追従：** デスクトップの各ウィンドウでシステムのライト／ダーク外観へ自動追従し、ライト・ダークそれぞれのカスタム配色を個別に保存できるようにしました。
- **モデル名検索フィルター：** ウィジェットとダッシュボードのモデル内訳で、選択期間の合計トークンと推定コストを保ったまま大文字・小文字を区別せずモデル名で絞り込めます。
- **Codex 設定でのアカウント切り替え：** 制限ページを開かなくても、Codex 制限設定画面からこの端末で使うローカルアカウントを直接切り替えられるようにしました。

### 変更
- **無彩色のライト・ダークテーマ：** Porcelain と Obsidian を色味のないライト／ダークプリセットへ置き換えて 1 行のテーマ選択に統合し、新規インストール時のガラス深度 0 と低い不透明度を既定にしつつ保存済み配色は保持します。

### 改善
- **ウィジェット枠と縮小バブルの描画負荷軽減：** ウィジェット外枠と折りたたみバブルの背景ぼかしフィルターを外し、アニメーション時の Chromium ウィンドウ全体の再描画負荷を下げました。
- **履歴の当日差分更新：** 通常更新では当日のローカル使用量のみを取得し、起動時・日付変更・6 時間ごと・手動の全量照合結果を維持するとともに、Tokscale の Codex 日付インデックス最適化を取り込みました。
- **セッション完了クローズリング：** 従来のスピナーをコンポジター駆動のオープンリングへ刷新し、ターン終了時にチェックマークへ閉じるアニメーションと視覚効果軽減時の静止表示に対応しました。

### 修正
- **Mistral Vibe 3.x トラッキング復旧：** 同梱 Tokscale を更新し、従来セッション互換を保ったままキャッシュ入力を含む Mistral Vibe 3.x 統合セッションの使用量を取得できるようにしました。
- **New API 利用額リクエストのタイムアウト延長：** New API の利用額取得タイムアウトを 3 秒から 10 秒へ延長し、低速回線でも今日・今週・今月を個別に表示できるようにしました。
- **Edge Dock のサードパーティ利用額ポップアップ：** サードパーティ API の利用額詳細がカード内に収まらない場合でもポップアップで全文を表示し、Edge Dock での見切れを解消しました。
- **ライブフローの複数ツール配線色：** ライブフローの端末〜ワークスペース配線とパルスをワークスペース枠線と同じ順序で全アクティブツール色に合わせ、Pi のブランド色 6 桁 hex 表記を統一しました。
- **Claude のローカルコマンドと中断判定：** ローカルのスラッシュコマンドやユーザーによる中断後に Claude セッションが実行中のまま残る不具合を修正しました。
- **GitHub Copilot 認証デバイスコード保持：** 手動トークンエラーが出た場合でも認証待機中の GitHub デバイスコードを継続して表示・選択・コピーできるようにしました。
- **Edge Dock の取得失敗プロバイダー行表示：** 報告中アカウントがないクォータプロバイダーでもアイコン・名称・アカウントごとの失敗理由をサイドレールに表示し、Alibaba の失敗状態表示を維持しました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.109.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-Setup-0.109.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.109.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.109.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.109.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.109.0/Token-Monitor-0.109.0-x86_64.AppImage)

</details>

</details>
