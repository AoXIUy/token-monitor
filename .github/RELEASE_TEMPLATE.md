# English

## What's changed

<!-- app-update-notes:en:start -->
### Added

- **System monitor** shows live CPU, memory, GPU, network and disk activity in the Dashboard, along with the apps using the most resources. This experimental feature is off by default. Turn it on in **Settings → General → Experimental features**.
- You can also **check the system status of your other computers** from the same Dashboard. Update the Hub and each device first, then turn on **Share totals with Hub** on the computers you want to see. Process names stay on the device.
- **System monitor** readings can also be added to **Home** and **Edge Dock**.
- You can now save your **yearly recap** as a video in portrait, square or landscape.
- **Rank trends** replays how up to 50 people on the monthly or all-time leaderboard moved over the last 14 days.
- On Linux, **Hide taskbar icon** is now available in X11 and XWayland sessions.

### Changed

- In **Live Flow**, a main session's card lists only the models used in its own conversation. Context usage has moved to the hover details.
- The **macOS** installer window has a new design.

### Improved

- **Live Flow** keeps more running subagents and devices visible before grouping them.
- Cards in the **Dashboard** move smoothly when you switch between Live Flow, 2D and 3D.
- File watching and the **Hub** use less memory, and large session histories load faster.
- The **community leaderboard** makes fewer requests when you browse and refresh rankings.

### Fixed

- Ended sessions in **Live Flow** no longer swap places when late usage arrives.
- Partial history at startup or newly filled missing days no longer cause a **leaderboard** account to be held for review by mistake.
- On **Linux**, the Dashboard, quota history and setup windows no longer lose their transparent background or rounded corners.
<!-- app-update-notes:en:end -->

## Download

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.zip)
- **Windows Installer** — [Token-Monitor-Setup-0.129.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-Setup-0.129.0.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.129.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.129.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.129.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.129.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.129.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.AppImage)

The arm64 macOS app was cross-built on an Intel Mac. Its architecture and signature were checked without running it on Apple Silicon. It uses an ad-hoc signature and has no Apple notarization. macOS may block first launch. Open the DMG and drag Token Monitor to Applications. Use View release for manual updates. This build omits the WidgetKit extension.

Windows builds are unsigned and may show an unknown publisher warning. Check downloads against [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/SHA256SUMS).

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 新增

- **系统监控**可在仪表板中实时显示 CPU、内存、GPU、网络和磁盘活动，以及占用资源最多的应用。此实验性功能默认关闭，可在**设置 → 常规 → 实验性功能**中开启。
- 你也可以在同一个仪表板**查看其他电脑的系统状态**。请先更新 Hub 和各台设备，再在要查看的电脑上开启**分享总读数到 Hub**。进程名称仅保留在本机。
- **系统监控**的读数也可以添加到**主页**和**侧边栏**。
- **年度回顾**现在可以保存为竖屏、方形或横屏视频。
- **名次走势**可回放本月或累计排行榜中最多 50 人在最近 14 天的排名变化。
- Linux 的 X11 和 XWayland 会话现在支持**隐藏任务栏图标**。

### 变更

- **实时流向**的主会话卡片只列出主对话使用的模型，上下文用量改为在悬停详情中显示。
- **macOS** 安装窗口换上了新设计。

### 改进

- **实时流向**会尽量显示更多运行中的子代理和设备，放不下时才合并。
- 在**仪表板**中切换实时流向、2D 和 3D 时，下方卡片会平滑移动。
- 文件监视和 **Hub** 占用的内存更少，大量会话历史的加载速度也更快。
- 浏览和刷新**社区排行榜**时，发出的请求更少。

### 修复

- **实时流向**中已结束的会话不再因用量延迟更新而互换位置。
- 启动时历史记录尚未完整，或补上缺少的日期时，**排行榜**账号不会再因此被误判为需要审核。
- 在 **Linux** 上，仪表板、额度历史和引导窗口不再丢失透明背景或圆角。
<!-- app-update-notes:zh:end -->

## 下载

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.zip)
- **Windows 安装版** — [Token-Monitor-Setup-0.129.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-Setup-0.129.0.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.129.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.129.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.129.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.129.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.129.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包为 arm64，已校验架构和签名，尚未在 Apple Silicon 上运行验收。应用使用 ad-hoc 签名，未经 Apple 公证，首次打开可能受系统限制。打开 DMG，将应用拖入“应用程序”。后续通过“查看 release”手动更新。本版不含 WidgetKit 扩展。

Windows 版未签名，系统可能提示发布者未知。请对照 [SHA256SUMS](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/SHA256SUMS) 核对下载文件。

---

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 新增

- **系統監控**可在儀表板即時顯示 CPU、記憶體、GPU、網路與磁碟活動，以及占用最多資源的應用程式。這項實驗性功能預設關閉，可在**設定 → 一般 → 實驗性功能**開啟。
- 你也可以在同一個儀表板**查看其他電腦的系統狀態**。請先更新 Hub 與各台裝置，再在要查看的電腦上開啟**分享總讀數到 Hub**。程序名稱只保留在本機。
- **系統監控**的讀數也可以加到**主頁**與**側邊欄**。
- **年度回顧**現在可以儲存為直式、方形或橫式影片。
- **名次走勢**可重播本月或累計排行榜中最多 50 人在最近 14 天的排名變化。
- Linux 的 X11 與 XWayland 工作階段現在支援**隱藏工作列圖示**。

### 變更

- **即時流向**的主會話卡片只列出主對話使用的模型，上下文用量改在懸停詳情中顯示。
- **macOS** 安裝視窗換上新設計。

### 改進

- **即時流向**會盡量顯示更多執行中的子代理與裝置，放不下時才合併。
- 在**儀表板**切換即時流向、2D 與 3D 時，下方卡片會平滑移動。
- 檔案監看與 **Hub** 占用的記憶體更少，大量會話歷史的載入速度也更快。
- 瀏覽與重新整理**社群排行榜**時，發出的請求更少。

### 修復

- **即時流向**中已結束的會話不再因用量延遲更新而互換位置。
- 啟動時歷史紀錄尚未完整，或補上缺少的日期時，**排行榜**帳號不會再因此被誤判為需要審核。
- 在 **Linux** 上，儀表板、額度歷史與引導視窗不再失去透明背景或圓角。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.zip)
- **Windows 安裝版** — [Token-Monitor-Setup-0.129.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-Setup-0.129.0.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.129.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.129.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.129.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.129.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.129.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.AppImage)

Mac 版在 Intel Mac 上交叉打包為 arm64，已檢查架構和簽章，尚未在 Apple Silicon 上執行驗收。應用程式使用 ad-hoc 簽章，未經 Apple 公證，首次開啟時可能受到系統限制。請手動更新。本版不含 WidgetKit 延伸功能。

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 추가

- **시스템 모니터**를 켜면 대시보드에서 CPU, 메모리, GPU, 네트워크, 디스크 활동과 리소스를 많이 쓰는 앱을 실시간으로 볼 수 있습니다. 이 실험적 기능은 기본적으로 꺼져 있으며 **설정 → 일반 → 실험적 기능**에서 켤 수 있습니다.
- 같은 대시보드에서 **다른 컴퓨터의 시스템 상태**도 확인할 수 있습니다. 먼저 Hub와 각 기기를 업데이트한 뒤, 확인할 컴퓨터에서 **Hub에 합계 공유**를 켜세요. 프로세스 이름은 해당 기기에만 남습니다.
- **시스템 모니터**의 수치를 **홈**과 **가장자리 도크**에도 추가할 수 있습니다.
- **연간 회고**를 세로, 정사각형, 가로 영상으로 저장할 수 있습니다.
- **순위 추이**에서 월간 또는 전체 기간 순위표에 오른 최대 50명의 최근 14일 순위 변화를 재생할 수 있습니다.
- Linux의 X11 및 XWayland 세션에서도 **작업 표시줄 아이콘 숨기기**를 사용할 수 있습니다.

### 변경

- **실시간 흐름**의 상위 세션 카드에는 해당 대화에서 사용한 모델만 표시됩니다. 컨텍스트 사용량은 마우스 오버 정보에서 확인할 수 있습니다.
- **macOS** 설치 창의 디자인이 새로워졌습니다.

### 개선

- **실시간 흐름**에서 실행 중인 하위 에이전트와 기기를 더 많이 표시하고, 공간이 부족할 때만 묶습니다.
- **대시보드**에서 실시간 흐름, 2D, 3D를 전환할 때 아래 카드가 부드럽게 움직입니다.
- 파일 감시와 **Hub**의 메모리 사용량이 줄고, 많은 세션 기록을 더 빠르게 불러옵니다.
- **커뮤니티 순위표**를 둘러보거나 새로 고칠 때 보내는 요청이 줄었습니다.

### 수정

- **실시간 흐름**에서 종료된 세션의 순서가 뒤늦게 반영된 사용량 때문에 바뀌지 않습니다.
- 시작할 때 기록이 아직 완전하지 않거나 빠진 날짜를 채웠다는 이유로 **순위표** 계정이 검토 대상으로 잘못 보류되던 문제를 수정했습니다.
- **Linux**에서 대시보드, 한도 기록, 설정 안내 창의 투명 배경이나 둥근 모서리가 사라지던 문제를 수정했습니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.zip)
- **Windows 설치 버전** — [Token-Monitor-Setup-0.129.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-Setup-0.129.0.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.129.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.129.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.129.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.129.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.129.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.AppImage)

Intel Mac에서 arm64용으로 빌드하여 아키텍처와 서명을 확인했습니다. Apple Silicon 실행 테스트는 진행하지 않았습니다. Mac 앱은 임시 서명되었으며 Apple 공증을 받지 않아 첫 실행이 차단될 수 있습니다. 수동으로 업데이트해 주세요. WidgetKit 확장은 포함되지 않습니다.

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 追加

- **システムモニター**を使うと、CPU、メモリ、GPU、ネットワーク、ディスクの状況と、リソースを多く使っているアプリをダッシュボードでリアルタイムに確認できます。この実験的な機能は初期設定ではオフです。**設定 → 一般 → 実験的な機能**でオンにできます。
- 同じダッシュボードで**ほかのコンピューターのシステム状況**も確認できます。先に Hub と各デバイスを更新してから、確認したいコンピューターで**合計を Hub に共有**をオンにしてください。プロセス名は各デバイスの外に送信されません。
- **システムモニター**の数値は**ホーム**と**エッジドック**にも追加できます。
- **年間の振り返り**を縦長、正方形、横長の動画として保存できるようになりました。
- **順位の推移**で、月間または全期間ランキングの最大50人について、直近14日間の順位の動きを再生できます。
- Linux の X11 と XWayland のセッションでも**タスクバーアイコンを非表示**を使えるようになりました。

### 変更

- **ライブフロー**の親セッションのカードには、その会話で使ったモデルだけが表示されます。コンテキスト使用量はホバー詳細で確認できます。
- **macOS** のインストール画面を新しいデザインにしました。

### 改善

- **ライブフロー**で、実行中のサブエージェントとデバイスをより多く表示し、収まらない分だけをまとめるようになりました。
- **ダッシュボード**でライブフロー、2D、3D を切り替えると、下のカードが滑らかに動きます。
- ファイル監視と **Hub** のメモリ使用量を減らし、大量のセッション履歴をより速く読み込めるようにしました。
- **コミュニティランキング**の閲覧時と更新時のリクエストを減らしました。

### 修正

- **ライブフロー**で、使用量が遅れて反映されたときに終了済みセッションの並び順が入れ替わる問題を修正しました。
- 起動時に履歴が揃っていない場合や、欠けていた日付を補った場合に、**ランキング**のアカウントが誤って審査待ちになる問題を修正しました。
- **Linux** で、ダッシュボード、上限の履歴、初期設定の各ウィンドウの透明な背景や角丸が失われる問題を修正しました。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **macOS 13+ · Apple Silicon** — [DMG](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.dmg) · [ZIP](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.zip)
- **Windows インストーラー** — [Token-Monitor-Setup-0.129.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-Setup-0.129.0.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.129.0.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.129.0-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.129.0-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-x86_64.AppImage)
- **Linux arm64** — [Token-Monitor-0.129.0-arm64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.deb)
- **Linux arm64 AppImage** — [Token-Monitor-0.129.0-arm64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.129.0/Token-Monitor-0.129.0-arm64.AppImage)

Intel Mac で arm64 向けにビルドし、アーキテクチャと署名を確認しました。Apple Silicon での動作は未確認です。Mac 版はアドホック署名で、Apple の公証を受けていないため、初回起動が制限される場合があります。更新は手動で行ってください。WidgetKit 拡張は含まれません。

</details>

</details>

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.128.1...v0.129.0">v0.128.1...v0.129.0</a></summary>

<!-- github-generated-release-notes -->

</details>
