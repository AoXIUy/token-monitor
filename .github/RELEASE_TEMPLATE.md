# English

## What's changed

<!-- app-update-notes:en:start -->
### Added

- The **community leaderboard** is now available in the main app and Dashboard. You can browse without signing in or join with your GitHub account.
- Before joining, choose which devices to include and preview the data for each day. Joining makes all available daily usage records from those devices public.
- Select someone on the leaderboard to view their profile, usage trends and the tools and models they used each day. You can also download a ranking card from the leaderboard website.

### Improved

- Antigravity Account Manager shows progress and a Cancel button as soon as you start warming up a single account.
- **WorkBuddy** subagents appear under their parent conversation. Open a subagent to see its own session details.
- On **Linux**, monitoring many session folders in the background uses less CPU.
- The **yearly recap** plays more smoothly as you move between chapters.

### Fixed

- On Windows, Antigravity warmup now uses the configured proxy and can finish even if a CLI subprocess keeps a pipe open.
- If one tool times out during a refresh of today’s usage, other tools can still update.
- A refresh of today’s usage no longer drops previously recorded usage when a session file disappears.
- The **Dashboard** can show totals, sessions and projects for a selected device even when another synced device’s history is incomplete.
- Forking an **Antigravity** conversation no longer counts the shared history twice when the original is archived.
- **Antigravity** `/btw` side questions now show their titles when available instead of conversation IDs.
- **Claude Code** session details no longer undercount tokens when a reply reports usage in several parts.
- **WorkBuddy 5.x** session durations now include the time spent on model calls.
- On **Windows**, the **Collect local Codex Work usage** setting now works even when the Codex desktop app starts with features like system proxy support enabled.
- You can turn off **Cursor** tracking even after your login expires.
- The **OpenAI API Credits** bar on Home now uses the total reported by the plugin, so a partial balance no longer looks full.
- The **activity heatmap** now fills the width of Home on wide panels.
- On **Windows**, usage in folders reached through directory junctions now updates without waiting for the next full scan.
- Token Monitor leaves **custom-pricing.json** untouched if it cannot read or parse the file.
<!-- app-update-notes:en:end -->

## Download

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-arm64.zip)
- **Windows Installer** — [Token-Monitor-Setup-0.126.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-Setup-0.126.1.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.126.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.126.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.126.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-x86_64.AppImage)

The arm64 app was cross-built on an Intel Mac. Its architecture and signature were checked without running it on Apple Silicon. It uses an ad-hoc signature and has no Apple notarization. macOS may block first launch. Open the DMG and drag Token Monitor to Applications. Use View release for manual updates. This build omits the WidgetKit extension.

Windows builds are unsigned and may show an unknown publisher warning. Check downloads against [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/SHA256SUMS).

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 新增

- **社区排行榜**现已上线，可直接在主应用或仪表板查看，无需登录。如想参与排名，可使用 GitHub 账号加入。
- 加入前可选择要分享用量的设备，并逐日预览将公开的数据。加入后，所选设备已有的每日用量记录都会公开。
- 点击排行榜中的用户即可查看个人资料、用量趋势以及每天使用的工具和模型，还可以在排行榜网站下载排名卡片。

### 改进

- 在 Antigravity 账号管理器中预热单个账号时，进度条和取消按钮会立即显示。
- 在会话列表中，**WorkBuddy** 的子代理会显示在所属对话下方。点击子代理即可查看它的会话详情。
- 在 **Linux** 上，后台监测大量会话目录时的 CPU 占用更低。
- **年度回顾**切换章节时，动画更流畅。

### 修复

- 修复 Windows 上 Antigravity 预热可能一直卡住的问题。预热时会沿用已配置的代理。
- 刷新今日用量时，即使某个工具超时，其他工具的用量仍可更新。
- 即使找不到原来的会话文件，刷新今日用量时也会保留已记录的用量。
- 即使其他同步设备的历史记录不完整，你仍可在**仪表板**查看所选设备的总用量、会话和项目。
- **Antigravity** 原对话归档后，不再重复计算原对话与分支共有的历史用量。
- 在 **Antigravity** 中使用 `/btw` 提问时，如果问题已有标题，会话列表就会用它代替对话 ID。
- **Claude Code** 分多次报告同一条回复的用量时，会话详情不再少算 Tokens。
- **WorkBuddy 5.x** 的会话时长现在会计入模型调用耗时。
- 在 **Windows** 上为 Codex 桌面应用开启系统代理等功能后，“收集本机 Codex Work 用量”也能正常工作。
- **Cursor** 登录过期后，仍可关闭用量追踪。
- 主页会根据 **OpenAI API Credits** 插件提供的总额计算余额占比，修复了余额只剩一部分时进度条仍显示满格的问题。
- 加宽主页后，**活动热力图**会随之铺满面板，右侧不再留白。
- 在 **Windows** 上，通过目录联接访问的文件夹有新用量时，不必再等到下次完整扫描才会更新。
- 无法读取或解析 **custom-pricing.json** 时，Token Monitor 会保留原文件。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-arm64.zip)
- **Windows 安装版** — [Token-Monitor-Setup-0.126.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-Setup-0.126.1.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.126.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.126.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.126.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-x86_64.AppImage)

Mac 版在 Intel Mac 上交叉打包为 arm64，已校验架构和签名，尚未在 Apple Silicon 上运行验收。应用使用 ad-hoc 签名，未经 Apple 公证，首次打开可能受系统限制。打开 DMG，将应用拖入“应用程序”。后续通过“查看 release”手动更新。本版不含 WidgetKit 扩展。

Windows 版未签名，系统可能提示发布者未知。请对照 [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/SHA256SUMS) 核对下载文件。

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 新增

- **社群排行榜**現已推出，無須登入即可在主應用程式或儀表板查看。想參與排名，可使用 GitHub 帳號加入。
- 加入前可選擇要分享用量的裝置，逐日預覽將公開的資料。加入後，所選裝置已有的每日用量紀錄都會公開。
- 點選排行榜上的使用者，即可查看對方的個人檔案、用量趨勢與每天使用的工具和模型。你也可以在排行榜網站下載排名卡片。

### 改進

- 在 Antigravity 帳號管理員中預熱單一帳號時，會立即顯示進度列與取消按鈕。
- 在會話清單中，**WorkBuddy** 的子代理會顯示在所屬對話下方。點選子代理即可查看它的會話詳情。
- 在 **Linux** 上，背景監測大量會話目錄時的 CPU 使用率更低。
- **年度回顧**切換章節時，動畫更流暢。

### 修復

- 修正 Windows 上 Antigravity 預熱可能卡住的問題。預熱時會沿用已設定的代理伺服器。
- 重新整理今日用量時，即使某個工具逾時，其他工具的用量仍可更新。
- 即使找不到原本的會話檔案，重新整理今日用量時也會保留已記錄的用量。
- 即使其他同步裝置的歷史紀錄不完整，你仍可在**儀表板**查看所選裝置的總用量、會話與專案。
- **Antigravity** 原對話封存後，不再重複計算原對話與分支共有的歷史用量。
- 在 **Antigravity** 中使用 `/btw` 提問時，若問題已有標題，會話清單就會以標題取代對話 ID。
- **Claude Code** 分多次回報同一則回覆的用量時，會話詳情不再少算 Token。
- **WorkBuddy 5.x** 的會話時長現在會計入模型呼叫所花的時間。
- 在 **Windows** 上為 Codex 桌面版開啟系統代理等功能後，「收集本機 Codex Work 用量」也能正常運作。
- **Cursor** 登入過期後，仍可關閉用量追蹤。
- 主頁會依 **OpenAI API Credits** 外掛提供的總額計算餘額比例，修正了餘額只剩一部分時進度條仍顯示滿格的問題。
- 加寬主頁後，**活動熱力圖**會隨之填滿面板，右側不再留白。
- 在 **Windows** 上，透過目錄接合點存取的資料夾有新用量時，不必再等到下次完整掃描才會更新。
- 無法讀取或解析 **custom-pricing.json** 時，Token Monitor 會保留原始檔案。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-arm64.zip)
- **Windows 安裝版** — [Token-Monitor-Setup-0.126.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-Setup-0.126.1.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.126.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.126.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.126.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-x86_64.AppImage)

Mac 版在 Intel Mac 上交叉打包為 arm64，已檢查架構和簽章，尚未在 Apple Silicon 上執行驗收。應用程式使用 ad-hoc 簽章，未經 Apple 公證，首次開啟時可能受到系統限制。請手動更新。本版不含 WidgetKit 延伸功能。

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가

- 기본 앱과 대시보드에 **커뮤니티 순위표**가 추가됐습니다. 로그인 없이 둘러볼 수 있고, 순위에 참여하려면 GitHub 계정으로 가입하면 됩니다.
- 참여하기 전에 사용량을 공유할 기기를 선택하고 공개될 데이터를 날짜별로 미리 볼 수 있습니다. 참여하면 선택한 기기에 남아 있는 일별 사용 기록이 모두 공개됩니다.
- 순위표에서 사용자를 선택하면 프로필과 사용량 추이, 날짜별로 사용한 도구와 모델을 볼 수 있습니다. 순위표 웹사이트에서는 순위 카드도 다운로드할 수 있습니다.

### 개선

- Antigravity 계정 관리자에서 단일 계정 예열을 시작하면 진행 표시줄과 취소 버튼이 즉시 나타납니다.
- **WorkBuddy** 하위 에이전트가 상위 대화 아래에 표시됩니다. 각 에이전트를 선택하면 해당 세션의 세부 정보를 볼 수 있습니다.
- **Linux**에서 많은 세션 폴더를 백그라운드로 감시할 때 CPU 사용량이 줄었습니다.
- **연간 회고**에서 다음 장으로 넘어갈 때 애니메이션이 더 부드럽게 이어집니다.

### 수정

- Windows에서 Antigravity 계정 예열이 끝나지 않던 문제를 해결했습니다. 예열 시 설정한 프록시를 사용합니다.
- 오늘 사용량을 새로 고칠 때 한 도구에서 시간 초과가 발생해도 다른 도구의 사용량은 계속 갱신됩니다.
- 세션 파일이 사라져도 오늘 사용량을 새로 고칠 때 기존 사용 기록이 누락되지 않습니다.
- 다른 동기화 기기의 기록이 불완전해도 **대시보드**에서 선택한 기기의 총사용량, 세션, 프로젝트를 볼 수 있습니다.
- **Antigravity**에서 원본 대화가 보관된 경우 분기한 대화와 겹치는 사용량이 두 번 집계되지 않습니다.
- **Antigravity**의 `/btw` 질문에 제목이 있으면 대화 ID 대신 제목이 표시됩니다.
- **Claude Code**가 한 답변의 사용량을 여러 번에 나눠 보고해도 세션 세부 정보에서 토큰이 누락되지 않습니다.
- **WorkBuddy 5.x** 세션 시간에 모델 호출 시간이 반영됩니다.
- **Windows**에서 시스템 프록시 등의 기능을 켜고 Codex 데스크톱 앱을 실행해도 로컬 Codex Work 사용량을 수집할 수 있습니다.
- **Cursor** 로그인이 만료되어도 사용량 추적을 끌 수 있습니다.
- 홈의 **OpenAI API Credits** 막대가 플러그인에서 제공한 총액을 기준으로 남은 비율을 표시해 잔액이 일부만 남아도 가득 차 보이던 문제를 해결했습니다.
- 홈 패널을 넓히면 **활동 히트맵**도 가로폭에 맞게 늘어나 오른쪽에 빈 공간이 남지 않습니다.
- **Windows**에서 디렉터리 정션으로 연결된 폴더의 사용량이 다음 전체 스캔을 기다리지 않고 갱신됩니다.
- **custom-pricing.json** 파일을 읽거나 해석할 수 없을 때 원본을 덮어쓰지 않습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-arm64.zip)
- **Windows 설치 버전** — [Token-Monitor-Setup-0.126.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-Setup-0.126.1.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.126.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.126.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.126.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-x86_64.AppImage)

Intel Mac에서 arm64용으로 빌드하여 아키텍처와 서명을 확인했습니다. Apple Silicon 실행 테스트는 진행하지 않았습니다. Mac 앱은 임시 서명되었으며 Apple 공증을 받지 않아 첫 실행이 차단될 수 있습니다. 수동으로 업데이트해 주세요. WidgetKit 확장은 포함되지 않습니다.

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加

- メインアプリとダッシュボードに**コミュニティランキング**が登場しました。ログインなしで閲覧でき、GitHub アカウントで参加できます。
- 参加前に使用量を共有するデバイスを選び、公開されるデータを日ごとに確認できます。参加すると、選んだデバイスに残っている日別の使用履歴がすべて公開されます。
- ランキングでユーザーを選ぶと、プロフィールや使用量の推移、日ごとに使ったツールとモデルを確認できます。ランキングサイトでは順位カードもダウンロードできます。

### 改善

- Antigravity アカウントマネージャーで個別のアカウントのウォームアップを開始すると、進行状況とキャンセルボタンがすぐに表示されます。
- **WorkBuddy** のサブエージェントが親の会話の下にまとまり、個別のセッション詳細を開けるようになりました。
- **Linux** で多数のセッションフォルダをバックグラウンドで監視する際の CPU 使用率を抑えました。
- **年間の振り返り**で章が切り替わるときのアニメーションが滑らかになりました。

### 修正

- Windows で Antigravity のウォームアップが終了しないことがある問題を修正しました。ウォームアップには設定済みのプロキシが使われます。
- 今日の使用量を更新中に一つのツールがタイムアウトしても、ほかのツールの使用量は更新できます。
- セッションファイルがなくなっても、今日の使用量の更新時に記録済みの使用量が集計から抜け落ちなくなりました。
- 同期中のほかのデバイスの履歴が不完全でも、**ダッシュボード**で選択したデバイスの合計使用量、セッション、プロジェクトを確認できます。
- **Antigravity** で元の会話がアーカイブされても、分岐先と共通の履歴を二重に計上しなくなりました。
- **Antigravity** の `/btw` の質問にタイトルがある場合、会話 ID の代わりにタイトルが表示されます。
- **Claude Code** が一つの回答の使用量を複数回に分けて報告しても、セッション詳細でトークン数が過少に表示されなくなりました。
- **WorkBuddy 5.x** のセッション時間にモデルの呼び出しにかかった時間が反映されます。
- **Windows** でシステムプロキシなどの機能を有効にして Codex デスクトップアプリを起動しても、ローカルの Codex Work 使用量を収集できます。
- **Cursor** のログイン期限が切れても使用量の追跡をオフにできます。
- ホームの **OpenAI API Credits** バーがプラグインの報告した総額に対する残高の割合を示すようになり、残高が少なくても満タンに見える問題を修正しました。
- ホームの幅を広げると**アクティビティのヒートマップ**も広がり、右側に余白が残らなくなりました。
- **Windows** でディレクトリジャンクション経由のフォルダの使用量が、次のフルスキャンを待たずに更新されます。
- **custom-pricing.json** を読み取れない場合や解析できない場合に、元のファイルを上書きしなくなりました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-arm64.zip)
- **Windows インストーラー** — [Token-Monitor-Setup-0.126.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-Setup-0.126.1.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.126.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.126.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.126.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.126.1/Token-Monitor-0.126.1-x86_64.AppImage)

Intel Mac で arm64 向けにビルドし、アーキテクチャと署名を確認しました。Apple Silicon での動作は未確認です。Mac 版はアドホック署名で、Apple の公証を受けていないため、初回起動が制限される場合があります。更新は手動で行ってください。WidgetKit 拡張は含まれません。

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.125.0...v0.126.1">v0.125.0...v0.126.1</a></summary>

<!-- github-generated-release-notes -->

</details>
