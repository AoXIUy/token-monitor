# English

## What's changed

<!-- app-update-notes:en:start -->
### Fixed
- Quota CLI probes on Windows now honor fixed Windows system proxy settings and bypass rules when no app or environment proxy is configured.
- **Antigravity** CLI quota probes now back off after timeouts instead of retrying every few seconds, preventing repeated interactive browser OAuth popups on older CLI builds when offline or unauthenticated.
<!-- app-update-notes:en:end -->
## Download

- **Windows Installer** — [Token-Monitor-Setup-0.117.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-Setup-0.117.1.exe) (recommended)
- **Windows Portable** — [Token-Monitor-0.117.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1.exe) (no install required)
- **Linux amd64** — [Token-Monitor-0.117.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.117.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1-x86_64.AppImage)

<details>
<summary><strong>First launch and other notes</strong></summary>

### First launch

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.117.1-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.117.1-x86_64.AppImage` then run it.

### Other notes

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale is bundled with this app and updated through Token Monitor releases. See **Settings → General → Advanced → Tokscale** for the version and fork build identifier. Tokscale is MIT, open-source: https://github.com/junhoyeo/tokscale

</details>

---

# 中文

## 更新内容

<!-- app-update-notes:zh:start -->
### 修复
- Windows 上未配置应用代理或环境变量代理时，额度 CLI 探测现在会自动继承系统代理和绕过规则。
- **Antigravity** CLI 额度探测在超时后会按阶梯冷却退避，不再每隔数秒反复重试，避免离线或未登录时旧版 CLI 持续弹出浏览器 OAuth 登录页。
<!-- app-update-notes:zh:end -->

## 下载

- **Windows 安装版** — [Token-Monitor-Setup-0.117.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-Setup-0.117.1.exe)（推荐）
- **Windows 便携版** — [Token-Monitor-0.117.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1.exe)（免安装）
- **Linux amd64** — [Token-Monitor-0.117.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.117.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1-x86_64.AppImage)

<details>
<summary><strong>首次启动与其他说明</strong></summary>

### 首次启动

**Windows:** Unsigned fork executables; Windows may show an unknown publisher warning.

**Linux:** `.deb`: `sudo apt install ./Token-Monitor-0.117.1-amd64.deb`; AppImage: `chmod +x Token-Monitor-0.117.1-x86_64.AppImage` then run it.

### 其他说明

This fork publishes Windows x64 and Linux Debian / AppImage packages.

### tokscale dependency

Tokscale 已随应用内置，并通过 Token Monitor 发布版本更新。你可以在 **设置 → 常规 → 高级 → Tokscale** 查看版本和 fork 构建标识。Tokscale 是 MIT 开源项目：https://github.com/junhoyeo/tokscale

</details>

---

<details>
<summary><strong>Full Changelog:</strong> <a href="https://github.com/AoXIUy/token-monitor/compare/v0.117.0...v0.117.1">v0.117.0...v0.117.1</a></summary>

<!-- github-generated-release-notes -->

</details>

<details>
<summary>繁體中文 · 한국어 · 日本語</summary>

<details>
<summary><strong>繁體中文</strong></summary>

## 繁體中文

## 更新內容

<!-- app-update-notes:zh-TW:start -->
### 修復
- Windows 上未設定應用程式代理或環境變數代理時，額度 CLI 探測現在會自動繼承系統代理與繞過規則。
- **Antigravity** CLI 額度探測在逾時後會依階梯冷卻退避，不再每隔數秒反覆重試，避免離線或未登入時舊版 CLI 持續彈出瀏覽器 OAuth 登入頁。
<!-- app-update-notes:zh-TW:end -->

## 下載

- **Windows 安裝版** — [Token-Monitor-Setup-0.117.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-Setup-0.117.1.exe)（推薦）
- **Windows 便攜版** — [Token-Monitor-0.117.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1.exe)（免安裝）
- **Linux amd64** — [Token-Monitor-0.117.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.117.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1-x86_64.AppImage)

</details>

<details>
<summary><strong>한국어</strong></summary>

## 한국어

## 업데이트 내용

<!-- app-update-notes:ko:start -->
### 수정
- Windows에서 앱 프록시나 환경 변수 프록시가 설정되지 않은 경우, 한도 CLI 프로브가 고정 Windows 시스템 프록시와 우회 규칙을 따릅니다.
- **Antigravity** CLI 한도 프로브가 시간 초과 후 몇 초마다 재시도하지 않고 단계적으로 대기하여, 오프라인이거나 로그인되지 않은 상태에서 구버전 CLI가 브라우저 OAuth 로그인 창을 반복해서 여는 문제를 방지합니다.
<!-- app-update-notes:ko:end -->

## 다운로드

- **Windows 설치 버전** — [Token-Monitor-Setup-0.117.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-Setup-0.117.1.exe) (권장)
- **Windows 포터블 버전** — [Token-Monitor-0.117.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1.exe) (설치 필요 없음)
- **Linux amd64** — [Token-Monitor-0.117.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.117.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1-x86_64.AppImage)

</details>

<details>
<summary><strong>日本語</strong></summary>

## 日本語

## 更新内容

<!-- app-update-notes:ja:start -->
### 修正
- Windows でアプリプロキシや環境変数プロキシが未設定の場合、上限 CLI プローブが固定の Windows システムプロキシとバイパス規則に従うようになりました。
- **Antigravity** CLI の上限プローブがタイムアウト後に数秒おきに再試行せず段階的に待機するようになり、オフラインや未ログイン時に旧版 CLI がブラウザの OAuth ログイン画面を繰り返し開く問題を防ぎます。
<!-- app-update-notes:ja:end -->

## ダウンロード

- **Windows インストーラー** — [Token-Monitor-Setup-0.117.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-Setup-0.117.1.exe)（推奨）
- **Windows ポータブル版** — [Token-Monitor-0.117.1.exe](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1.exe)（インストール不要）
- **Linux amd64** — [Token-Monitor-0.117.1-amd64.deb](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1-amd64.deb)
- **Linux x86_64 AppImage** — [Token-Monitor-0.117.1-x86_64.AppImage](https://github.com/AoXIUy/token-monitor/releases/download/v0.117.1/Token-Monitor-0.117.1-x86_64.AppImage)

</details>

</details>
