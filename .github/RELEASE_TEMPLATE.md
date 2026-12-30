# English

## What's changed

<!-- app-update-notes:en:start -->
### Added

- **Live Flow** shows subagents as branches of their parent session and lists their token usage and the device they run on.
- When **T3 Code** delegates work to another device, the subagent appears under its parent session. Update both the Hub and the device running the subagent to use this feature.
- You can now check this week’s **community leaderboard** in the app, too.

### Changed

- **Token Monitor** has a new app icon.
- Automatic **leaderboard** uploads now send changes about every 5 minutes while the board is visible and every 25 minutes in the background.

### Improved

- In **Dashboard Overview**, scroll past the first 12 sessions to see the rest of the selected period.
- In **Live Flow**, running sessions keep their order as usage changes. Expand the chart to see more detail.
- The **leaderboard** keeps your scroll position when rankings refresh.
- The **community leaderboard** now transfers less data and makes fewer duplicate requests.

### Fixed

- **T3 Code** sessions waiting for approval or a reply no longer appear to be running.
- Slow **WSL** scans no longer hold up local Windows usage updates.
- **DeepSeek** spending history is preserved when the balance reaches zero.
- Saving a **custom model price** no longer brings back deleted prices or closes a newer draft.
- Finished **Antigravity** subagents no longer appear to be running for up to 10 more minutes.
- The **leaderboard** now counts CC Mirror usage under Claude instead of Other tools.
<!-- app-update-notes:en:end -->

## Download

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-arm64.zip)
- **Windows Installer** — [Token-Monitor-Setup-0.127.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-Setup-0.127.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.127.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.127.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.127.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-x86_64.AppImage)

The arm64 app was cross-built on an Intel Mac. Its architecture and signature were checked without running it on Apple Silicon. It uses an ad-hoc signature and has no Apple notarization. macOS may block first launch. Open the DMG and drag Token Monitor to Applications. Use View release for manual updates. This build omits the WidgetKit extension.

Windows builds are unsigned and may show an unknown publisher warning. Check downloads against [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/SHA256SUMS).

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 新增

- **实时流向**以分支形式显示主会话下的子代理，并标出各自的 Tokens 用量和运行设备。
- **T3 Code** 分派到其他设备的子代理会归入主会话。请同时更新 Hub 和运行子代理的设备。
- 现在也可以在 App 的**社区排行榜**查看本周排名。

### 变更

- **Token Monitor** 换上了全新图标。
- **排行榜**打开时约每 5 分钟自动上传一次用量变化，转到后台后约每 25 分钟上传一次。

### 改进

- 在仪表板的**总览**中，可滚动查看所选时段的会话，不再限于前 12 条。
- 在**实时流向**中，运行中的会话不再随用量变化重新排序。展开图表即可查看更多详情。
- **排行榜**刷新后会保留当前滚动位置。
- **社区排行榜**减少了不必要的数据传输和重复请求。

### 修复

- 等待批准或回复的 **T3 Code** 会话不再显示为运行中。
- **WSL** 扫描较慢时，Windows 本机用量也能及时更新。
- **DeepSeek** 余额归零后仍会保留消费记录。
- 保存**自定义模型单价**时，不会再恢复已删除的价格或关闭正在编辑的新草稿。
- **Antigravity** 子代理结束后，不会再继续显示为运行中长达 10 分钟。
- **排行榜**现在将 CC Mirror 用量计入 Claude，不再归入其他工具。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-arm64.zip)
- **Windows 安装版** — [Token-Monitor-Setup-0.127.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-Setup-0.127.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.127.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.127.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.127.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-x86_64.AppImage)

Mac 版在 Intel Mac 上交叉打包为 arm64，已校验架构和签名，尚未在 Apple Silicon 上运行验收。应用使用 ad-hoc 签名，未经 Apple 公证，首次打开可能受系统限制。打开 DMG，将应用拖入“应用程序”。后续通过“查看 release”手动更新。本版不含 WidgetKit 扩展。

Windows 版未签名，系统可能提示发布者未知。请对照 [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/SHA256SUMS) 核对下载文件。

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 新增

- **即時流向**以分支呈現主會話下的子代理，並標示各自的 Tokens 用量與執行裝置。
- **T3 Code** 指派到其他裝置的子代理會歸入主會話。請一併更新 Hub 與執行子代理的裝置。
- 現在也可以在 App 的**社群排行榜**查看本週排名。

### 變更

- **Token Monitor** 換上全新圖示。
- **排行榜**顯示時約每 5 分鐘自動上傳一次用量變化，切到背景後約每 25 分鐘上傳一次。

### 改進

- 在儀表板的**總覽**中，可捲動查看所選時段的會話，不再限於前 12 筆。
- **即時流向**中執行中的會話不再隨用量變化重新排序。展開圖表即可查看更多細節。
- **排行榜**重新整理後會保留目前的捲動位置。
- **社群排行榜**減少了不必要的資料傳輸與重複請求。

### 修復

- 等待核准或回覆的 **T3 Code** 會話不再顯示為執行中。
- **WSL** 掃描較慢時，Windows 本機用量仍可及時更新。
- **DeepSeek** 餘額歸零後仍會保留消費紀錄。
- 儲存**自訂模型單價**時，不會再還原已刪除的價格或關閉正在編輯的新草稿。
- **Antigravity** 子代理結束後，不會再持續顯示為執行中長達 10 分鐘。
- **排行榜**現在將 CC Mirror 用量計入 Claude，不再歸入其他工具。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-arm64.zip)
- **Windows 安裝版** — [Token-Monitor-Setup-0.127.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-Setup-0.127.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.127.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.127.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.127.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-x86_64.AppImage)

Mac 版在 Intel Mac 上交叉打包為 arm64，已檢查架構和簽章，尚未在 Apple Silicon 上執行驗收。應用程式使用 ad-hoc 簽章，未經 Apple 公證，首次開啟時可能受到系統限制。請手動更新。本版不含 WidgetKit 延伸功能。

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가

- **실시간 흐름**에서 상위 세션에 연결된 하위 에이전트별로 토큰 사용량과 실행 기기를 볼 수 있습니다.
- **T3 Code**가 다른 기기에 맡긴 작업도 상위 세션 아래에 표시됩니다. Hub와 하위 에이전트를 실행하는 기기를 모두 업데이트하세요.
- 앱의 **커뮤니티 순위표**에서도 이번 주 순위를 확인할 수 있습니다.

### 변경

- **Token Monitor**의 앱 아이콘이 새로워졌습니다.
- **순위표**를 보는 동안에는 약 5분마다, 백그라운드에서는 약 25분마다 변경된 사용량을 자동으로 업로드합니다.

### 개선

- 대시보드 **개요**에서 세션 목록을 스크롤하면 처음 12개 이후의 세션도 볼 수 있습니다.
- **실시간 흐름**에서 사용량이 바뀌어도 실행 중인 세션의 순서가 유지됩니다. 차트를 펼치면 더 자세히 볼 수 있습니다.
- **순위표**가 갱신되어도 스크롤 위치가 유지됩니다.
- **커뮤니티 순위표**에서 불필요한 데이터 전송과 중복 요청을 줄였습니다.

### 수정

- 승인이나 답변을 기다리는 **T3 Code** 세션이 더 이상 실행 중으로 표시되지 않습니다.
- **WSL** 스캔이 느려도 Windows 자체 사용량은 계속 갱신됩니다.
- **DeepSeek** 잔액이 0이 되어도 지출 내역이 유지됩니다.
- **사용자 지정 모델 가격**을 저장해도 삭제한 가격이 되살아나거나 새로 작성 중인 초안이 닫히지 않습니다.
- 종료된 **Antigravity** 하위 에이전트가 최대 10분간 실행 중으로 표시되던 문제를 수정했습니다.
- **순위표**에서 CC Mirror 사용량이 기타 도구 대신 Claude로 집계됩니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-arm64.zip)
- **Windows 설치 버전** — [Token-Monitor-Setup-0.127.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-Setup-0.127.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.127.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.127.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.127.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-x86_64.AppImage)

Intel Mac에서 arm64용으로 빌드하여 아키텍처와 서명을 확인했습니다. Apple Silicon 실행 테스트는 진행하지 않았습니다. Mac 앱은 임시 서명되었으며 Apple 공증을 받지 않아 첫 실행이 차단될 수 있습니다. 수동으로 업데이트해 주세요. WidgetKit 확장은 포함되지 않습니다.

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加

- **ライブフロー**で親セッションから分岐したサブエージェントごとに、トークン使用量と実行中のデバイスを確認できます。
- **T3 Code** が別のデバイスに作業を委ねた場合も、サブエージェントが親セッションの下に表示されます。Hub とサブエージェントの実行先を両方更新してください。
- アプリの**コミュニティランキング**でも今週の順位を確認できます。

### 変更

- **Token Monitor** のアプリアイコンが新しくなりました。
- **ランキング**の表示中は約5分ごと、バックグラウンドでは約25分ごとに使用量の変化を自動でアップロードします。

### 改善

- ダッシュボードの**概要**でセッション一覧をスクロールすると、選択期間の13件目以降も確認できます。
- **ライブフロー**で使用量が変わっても、実行中のセッションの並び順が変わらなくなりました。グラフを広げると詳細を確認できます。
- **ランキング**が更新されてもスクロール位置が保たれます。
- **コミュニティランキング**で不要なデータ転送と重複するリクエストを減らしました。

### 修正

- 承認や回答を待っている **T3 Code** のセッションが実行中と表示される問題を修正しました。
- **WSL** のスキャンに時間がかかっても、Windows 側の使用量は更新されます。
- **DeepSeek** の残高がゼロになっても支出履歴が保持されます。
- **カスタムモデル価格**を保存したときに、削除済みの価格が復活したり、編集中の新しい下書きが閉じたりする問題を修正しました。
- 終了した **Antigravity** のサブエージェントが最長10分間実行中と表示される問題を修正しました。
- **ランキング**で CC Mirror の使用量がその他のツールではなく Claude に集計されます。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-arm64.zip)
- **Windows インストーラー** — [Token-Monitor-Setup-0.127.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-Setup-0.127.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.127.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.127.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.127.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.127.0/Token-Monitor-0.127.0-x86_64.AppImage)

Intel Mac で arm64 向けにビルドし、アーキテクチャと署名を確認しました。Apple Silicon での動作は未確認です。Mac 版はアドホック署名で、Apple の公証を受けていないため、初回起動が制限される場合があります。更新は手動で行ってください。WidgetKit 拡張は含まれません。

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.126.1...v0.127.0">v0.126.1...v0.127.0</a></summary>

<!-- github-generated-release-notes -->

</details>
