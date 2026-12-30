# 此分支的正式桌面发布

发布仓库和应用内更新源均为 `AoXIUy/token-monitor`。此分支发布 Windows x64 安装版和便携版、Linux amd64 / arm64 `.deb` 与 x86_64 / arm64 AppImage、macOS arm64 DMG 和 ZIP。原作者与 MIT 版权保持不变。

发布源码必须通过 `npm run verify`，并有匹配的稳定版本 `package.json`、锁文件和 `docs/releases/<version>.md`。从 **Actions → Release → Run workflow → main** 手动发布，或推送 `v<version>` 标签，每次只选一种方式。手动发布按源码版本创建标签；已有标签必须指向当前源码提交。不要移动已发布标签或覆盖公开附件；新源码使用新版本。

工作流先在 Node 22 / 24 执行完整校验，然后在 Windows、Ubuntu x64 / arm64 和 macOS runner 打包。发布前检查 Windows 未签名状态、Debian 包名 / 版本 / amd64 与 arm64 架构、arm64 ELF 与原生扫描器执行、打包内的更新仓库和更新元数据引用。它生成 `SHA256SUMS` 与记录源码 SHA、平台、Windows 和 macOS 签名状态及公证状态的 `release-metadata.json`，先上传到草稿，确认所有附件上传完整后才公开并标记 latest。已公开的版本拒绝再次发布；仅允许相同源码的草稿恢复上传。

## Windows 签名与更新

维护者已选择发布未签名的 Windows 包。此流程不需要 Apple、SignPath 或代码签名 Secrets；不使用上游组织的签名权限。Windows 可能提示“未知发布者”。`build.win.verifyUpdateCodeSignature` 明确设为 `false`，打包的更新配置不声明签名发布者。安装版从本仓库通过 HTTPS 下载更新，并执行更新元数据的 SHA-512 完整性校验，但不执行 Authenticode 发布者验证。便携版通过“查看 release”手动更新。

未来切换到已签名发布，需要先取得自己有权限使用的代码签名身份，再恢复对应的构建 / 发布者验证并发布新版本。仓库保留的 SignPath 辅助脚本和配置是上游实现参考，不代表此 fork 已获得其签名授权。下载检查见 [code-signing.md](code-signing.md)。

## Linux 安装包

- **x86_64 / amd64**：运行 `npm run dist:linux` 构建 `Token-Monitor-<version>-amd64.deb`（`sudo apt install ./Token-Monitor-<version>-amd64.deb` 安装）；运行 `npm run dist:linux:appimage` 单独构建 `Token-Monitor-<version>-x86_64.AppImage`。发布时合并两份 `latest-linux.yml`，保留各自文件名、大小和 SHA-512。
- **arm64 / aarch64**：在原生 `ubuntu-24.04-arm` runner 上运行 `npm run dist:linux:arm64` 构建 `Token-Monitor-<version>-arm64.deb`（`sudo apt install ./Token-Monitor-<version>-arm64.deb` 安装）；运行 `npm run dist:linux:appimage:arm64` 单独构建 `Token-Monitor-<version>-arm64.AppImage`。通过 `bash scripts/verify-linux-arm64.sh <deb|appimage>` 校验 Debian 元数据、Electron / `tokscale` / `koffi` 的 `AArch64` ELF 架构并在原生 arm64 环境执行验证；发布时合并两份 `latest-linux-arm64.yml`。
- 两种架构的 `.deb` 与 AppImage 均在独立 runner 构建，避免 Debian 的 `package-type` 文件进入 AppImage；维护者字段使用仓库维护者的 GitHub noreply 地址。AppImage 赋予执行权限后运行并支持应用内下载更新，`.deb` 通过“查看 release”下载更新并重新安装。

## macOS Apple Silicon

Release 在 Intel Mac 上交叉构建 Apple Silicon 安装包。先运行普通的 `npm ci`、`npm run ensure:tokscale` 和 `node scripts/verify-vendored-tokscale.js`，用宿主机版本执行扫描器测试。然后执行 `npm ci --cpu=arm64 --ignore-scripts`，从锁文件安装 arm64 原生依赖。运行 `TOKEN_MONITOR_MAC_ADHOC=1 npm run dist:mac -- --config.npmRebuild=false`，避免把目标依赖重新编译成宿主机架构。打包使用固定 SHA-256 的 arm64 扫描器，Intel Mac 通过 `lipo` 检查目标架构。

运行 `bash scripts/verify-macos-arm64.sh` 解开 ZIP 并挂载 DMG，分别校验应用版本、ad-hoc 签名以及主程序、Electron 框架、tokscale 和 koffi 的 arm64 架构。在 Apple Silicon 上运行此脚本还会执行内置扫描器和 Electron 的 Node 模式。Intel Mac 无法执行这些 arm64 程序，实机首次启动和交互仍需另行验收。发布附件包含 `Token-Monitor-<version>-arm64.dmg`、`Token-Monitor-<version>-arm64.zip`、ZIP 的 blockmap 和 `latest-mac.yml`。

此构建适用于 macOS 13 及以上版本，仅包含桌面应用，不含 WidgetKit 扩展。应用使用 ad-hoc 签名，未经 Apple 公证，首次启动可能受系统限制。请先核对校验值并参阅 [Apple 的应用安全说明](https://support.apple.com/zh-cn/102445)。打包后的 `package.json` 通过 `macSigning` 标识此发行方式，客户端保留更新检查，通过“查看 release”手动下载安装。保留默认 Developer ID 构建及独立的 Widget 打包路径。

## 发布后验证

发布后下载公开附件，核对标签、`release-metadata.json` 源码 SHA、`SHA256SUMS`、更新元数据中的 SHA-512 和 Debian 架构。下载和静态校验不代表已经在真实 Windows、Linux 或 macOS 桌面上完成交互验收。

Android 仓库的签名和发布流程独立。桌面对话查询通过「设置 → 多设备同步」控制，默认开启；独立 Hub / Agent 仍需按[部署指南](session-conversations.md)分别启用。
