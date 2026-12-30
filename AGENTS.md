# AGENTS.md

This file provides shared project guidance for coding agents that load it. Read linked documents as needed. [Tripwires](#tripwires) cover constraints that are easy to break across subsystems.

## Commands

```bash
npm start          # launch the Electron widget (= npm run widget / npm run dev)
npm run hub        # start the Node hub on port 17321
npm run mcp        # start the standalone stdio MCP server for usage reports & queries
npm run agent      # start the headless collector→hub agent
npm run agent:once # one-shot collect+post, then exit (useful for cron/launchd)
npm test           # run the node:test suite (node --test "tests/**/*.test.js")
npm run lint       # ESLint flat config (eslint.config.js)
npm run typecheck  # TypeScript and opt-in JavaScript checks (no emit)
npm run verify     # lint + typecheck + test (single local entry point)
npm run sync:worker      # vendor src/shared/ closure into worker/src/shared/
npm run update:hub-build # update src/shared/hubBuildRegistry.json and run sync:worker
```

Automated verification is `npm run verify`; CI uses Node 22 and 24, with a smaller [docs-only matrix](docs/testing.md#ci-selection-and-time-zone-tests). Chokidar 6 sets the minimum supported Node version to 22.22.0.

New shared JavaScript modules start with `// @ts-check`. Existing JavaScript files opt in with JSDoc when touched for a reason. Desktop main-process `.mts` modules use erasable TypeScript with explicit import extensions and no emit. Keep their dependency graphs synchronous for CommonJS callers. See [Testing](docs/testing.md#typescript-in-the-desktop-main-process).

To dry-run the agent without posting: `npm run agent:once -- --dry-run`.

## Where guidance lives

Start with the section for the behavior you are changing. Follow other links only when you cross that boundary. For a long file, scan its headings first.

| Changing… | Read first |
|---|---|
| Runtime ownership, Worker isolation or generated state | [Entry points](docs/architecture.md#entry-points-and-the-worker-boundary) or [build identity](docs/architecture.md#generated-and-registered-state) |
| Usage accounting, archive or worker | [Scans and anchors](docs/architecture/collection.md#scans-and-anchors), [retention](docs/architecture/collection.md#session-retention) or [worker](docs/architecture/collection.md#usage-worker) |
| Watch roots, events or targeted refreshes | [Watching](docs/architecture.md#watching), [partition invariants](docs/providers/README.md#partition-invariants), and the matching provider note's source rules |
| Session grouping or live activity | [Relationships](docs/architecture.md#session-relationships) or [activity](docs/architecture/desktop.md#live-activity) |
| Limits runtime or provider requests | [Refresh](docs/architecture/limits.md#refresh-and-retention) or [transport](docs/architecture/limits.md#outbound-transport) |
| Settings, credentials or account identity | [Storage and redaction](docs/architecture.md#settings-and-credentials), [slots](docs/architecture/limits.md#account-storage) or [account owners](docs/desktop-account-owners.md) |
| Existing provider under `src/{shared,electron}/providers/<id>/` | Match the id with `grep -lE '^ids:.*[[, ]<id>[],]' docs/providers/*.md` and use `read_when`. If absent, check [layout](docs/providers/README.md#where-provider-code-lives), code and tests |
| Add or rename a tracked client | [Client checklist](docs/providers/README.md#adding-a-tracked-client) and [partition invariants](docs/providers/README.md#partition-invariants) |
| Add or rename a limits provider | [Limits checklist](docs/providers/README.md#adding-a-limits-provider) |
| Desktop windows, publication or plugins | [Desktop](docs/architecture/desktop.md) or [publication](docs/architecture/desktop.md#publication) |
| Hub persistence, sync or subscriptions | [Storage](docs/architecture/hub-sync.md#storage-and-shutdown), [sync](docs/architecture/hub-sync.md#shared-sync-content) or [subscriptions](docs/architecture/hub-sync.md#shared-subscriptions) |
| Device wire fields or HTTP endpoints | Matching endpoint in [API](docs/API.md). For ingest start with the [field index](docs/API.md#post-apiingest) |
| This fork's Node-Hub-only extensions (online conversations, realtime rates, approval alerts, reports & MCP, AI analysis & OpenClaw WeChat, Antigravity Account Manager snapshots) | [Entry points](docs/architecture.md#entry-points-and-the-worker-boundary), [API](docs/API.md), and the matching guide (`docs/session-conversations.md`, `docs/session-realtime.md`, `docs/approval-alerts.md`, `docs/reports-mcp.md`, `docs/openclaw-wechat.md`) |
| This fork's desktop release packaging, versioning, or GitHub release workflow | `docs/releasing-fork.md` |

Before changing runtime behavior, identify the relevant entry point, authoritative implementation, and affected callers. Scale investigation to the task; resolve any mismatch with documented contracts before editing.

Reading guidance does not require editing it. Update the narrowest relevant section in the same change when that change invalidates guidance or introduces a constraint a future change could silently break. Correct or remove stale text in place rather than appending history. Restoring documented behavior or refactoring usually needs no documentation edit.

## Tripwires

- **Worker isolation.** `worker/` cannot import above itself. Edit `src/shared/`, never the `@generated` copies under `worker/src/shared/`, then run `npm run sync:worker`; CI fails on drift. Modules in that closure stay free of Node built-ins. → `docs/architecture.md` (Entry points)
- **Hub build marker.** Run `npm run update:hub-build` once after the final Hub/shared change; never hand-edit generated Worker metadata. `limits/providers.js` is in the Hub core, so adding, reordering or renaming a limits provider moves the marker too. → `docs/architecture.md` (Generated and registered state)
- **tokscale binary.** Only app, agent and packaging entry points run `ensure:tokscale`; install, hub, lint, test and verify must never download it. → `docs/architecture.md` (Generated and registered state)
- **One full scan, exact deltas.** Full ticks read today/month/allTime from one `--window` scan, or serially on binaries without it; watch ticks scan `--today` only and apply an exact delta. Do not parallelise the scans or turn the delta into an estimate. → [Accounting](docs/architecture/collection.md#scans-and-anchors)
- **No watch cooldown.** The product promises 3–5 s updates; a mid-tick watch event re-arms the debounce. Do not add a cooldown, and do not watch the self-synced tokscale cache dirs (they re-trigger forever). → `docs/architecture.md` (Watching)
- **Client ids are partition keys.** Each tracked-client id must be a fixed point of `normalizeClientName()`, every tokscale alias must filter back to its parent, and the filter must never emit `synthetic`. → `docs/providers/README.md` (Partition invariants)
- **Limits refresh triggers.** Local token usage never triggers a limits refresh, and `burn-rate` stays out of `COOLDOWN_BYPASS_REASONS`. → [Refresh](docs/architecture/limits.md#refresh-and-retention)
- **Electron transport.** Provider calls take the injected transport. Under Chromium never set a `Host` header, keep `credentials: 'omit'`, and expect a cross-origin `Referer` with a path to be cancelled. → [Transport](docs/architecture/limits.md#outbound-transport)
- **Credentials stay in main.** Renderer settings are default-deny; a raw credential crosses only through an explicit allowlist. New fixed credentials declare a `storePath` in the provider's `account.js` (`CREDENTIAL_SETTING_PATHS` derives from it) — never a literal entry in `credentialStore.js`, never a provider-specific store. Limits account leaves must stay require-free; renderer form DTOs expose display/action metadata, never store paths, resolvers or secrets. → `docs/architecture.md` (Settings and credentials)
- **Public stats stay public.** In the Worker, the subscription version stamp and sync-settings revisions are added by `statsWithSubscriptionVersion()` on authenticated paths only; folding them into `getStats()` leaks through the unauthenticated public route. The Node hub has no public route, so its `getStats()` sets both directly. → [Subscriptions](docs/architecture/hub-sync.md#shared-subscriptions)
- **Balance quotas.** Key money display off `windows[].metric === 'credits'` through `limits/balanceDisplay.js`, never a provider whitelist; display-only percentages stay out of the wire shape. → [Balance quotas](docs/architecture/limits.md#balance-quotas)
- **Compatibility surfaces.** Settings keys, env vars, CLI flags, Hub endpoints and the wire shape have external users. Treat changes as breaking and plan the migration.
- **Node-Hub-only fork extensions and Hub build closure.** Online conversations, approval alerts, usage reports & `/api/mcp`, AI analysis & OpenClaw integrations, unified `/api/query/*`, and Antigravity Account Manager snapshots run only on Node Hub / Desktop Local Bridge — never add them to Cloudflare Worker. Every module statically imported by `src/hub/server.js` outside `CORE_SOURCE_FILES` must be registered in `scripts/hub-build-manifest.js` (`NODE_RUNTIME_SOURCE_FILES`), followed by `npm run update:hub-build`; `tests/shared/hubBuild.test.js` enforces the exact dependency closure.
- **Packaged Electron assets (`build.files`).** Runtime assets loaded by the packaged desktop app (such as `src/mcp/**/*`, `plugins/quota-alerts/evaluator.cjs`, and `skills/openclaw-token-monitor/**/*`) must be explicitly included in `package.json` → `build.files`. Local `npm start` reads from the worktree and hides missing `app.asar` entries.
- **Antigravity Account Manager isolation.** The standalone Account Manager (`src/electron/antigravityManager/`, `src/electron/renderer/antigravityManager.*`) stays independent from the usage/limits collectors; OAuth tokens, system keyring entries, encrypted `tokens.enc`, and device profiles never leave the desktop host. Only sanitized, credential-free pool snapshots (`src/shared/antigravityManagerProtocol.js`, ≤ 512 KiB) publish to `PUT /api/antigravity-manager/snapshot` and must never enter `DeviceRecord`, Worker, or public stats.
- **Fork release template and updater assertions.** `tests/shared/appUpdater.test.js` and `tests/shared/releaseArtifactNames.test.js` assert that `src/shared/appUpdater.js` derives `AoXIUy/token-monitor` from `package.json` → `repository.url` and that `.github/RELEASE_TEMPLATE.md` carries 5 aligned `<!-- app-update-notes:<locale>:start/end -->` blocks (`en`, `zh`, `zh-TW`, `ko`, `ja` with matching categories/item counts and no trailing PR references) plus one `Full Changelog` link matching `AoXIUy/token-monitor/compare/v<prev>...v<version>`.
- **SQLite WAL concurrent initialization.** Any SQLite store that multiple processes can open concurrently for the first time (such as `src/shared/providers/codex/localUsageStore.js`) must execute `PRAGMA journal_mode = WAL` separately before its schema transaction and verify that the returned mode is `wal`. Retry only `SQLITE_BUSY` on that WAL step with bounded short backoffs (`5, 10, 20, 40` ms) to avoid blocking UI threads; on any other error or exhausted retries, close and clear the database handle and rethrow. Never bundle `PRAGMA journal_mode = WAL` into a single unretried schema-creation `exec()`.
- **Cross-platform file-identity matching in tests.** When production code canonicalizes paths with `fs.realpathSync.native` (which expands Windows 8.3 short names such as `RUNNER~1`), tests intercepting `fs.openSync` / `fs.readSync` must not compare against plain `fs.realpathSync()` strings. Match opened file descriptors by `(dev, ino)` using `fs.fstatSync(fd, { bigint: true })` and `fs.statSync(target, { bigint: true })`, and assert both lower (`> 0`) and upper bounds on byte counters so missed matches cannot pass vacuously.
- **Time-zone exemption manifest synchronization.** Whenever a change causes an exempted test file to read local calendar dates or `TZ` (for example through `localDayKey` or `aggregateHistory`), regenerate `tests/timezone-exempt.json` on Linux with `node scripts/ci/timezone-manifest.js --write`, review `git diff -- tests/timezone-exempt.json`, run `node scripts/ci/timezone-manifest.js --check`, and verify affected tests across all seven CI time zones (`docs/testing.md#ci-selection-and-time-zone-tests`).

## Conventions

- **Consider ecosystem conventions first.** Justify a custom solution after weighing the standard library, framework or established pattern.
- **Work from evidence.** Fix demonstrated bugs and expected failures within scope without routine confirmation. Avoid speculative safeguards. Rarity alone cannot dismiss a correctness or security issue. Report material unresolved risks with evidence.
- **Validate at boundaries.** Normalize external and persisted data where it enters. Trust internal guarantees instead of repeating checks or masking invalid internal values with empty defaults, unless a new boundary or stronger invariant requires validation. Preserve compatibility checks.
- **Keep abstractions useful.** Extract helpers for meaningful duplication, clarity or ownership, including single-use helpers when appropriate. Avoid speculative reuse.
- **Don't add dependencies or new tooling without discussing it first** (in the issue or PR description).
- **Document a rule once.** Keep cross-runtime ownership and the reasons for shared constraints in [architecture](docs/architecture.md). Link to subsystem or provider guidance for exceptions. Keep local mechanics beside the code, regression scenarios in tests and change history in the PR. For public docs describe supported behavior, limits and examples. Verify claims against the implementation and prefer a lookup over a list that will drift.

### Commit messages

Use `<type>(<scope>): <subject>` with a conventional type (`feat`, `fix`, `refactor`, `docs`, `chore`, `perf`, `test`, …). Prefer the provider id for single-provider changes, otherwise the subsystem. Omit scope for cross-cutting changes. Aim for ≤72 characters. Add a body only for non-obvious rationale, tradeoffs or relevant issue context. Keep paragraphs unwrapped.

**Do:**

```
fix(dashboard): balance stat card widths
feat(wsl): scan usage from running WSL distros
docs(i18n): add Japanese README
```

**Don't** — vague subjects, or internal review/agent jargon (`P0`/`P1`, "review findings", "hardening pass"):

```
fix: address P0 review findings   ❌
fix: hardening pass round 2       ❌
fix: various improvements         ❌
```

Never add an AI `Co-Authored-By` trailer. **Do** keep the genuine human `Co-authored-by:` trailer on a multi-author squash (e.g. a maintainer follow-up on a contributor PR) and keep the `(#NN)` PR-number suffix GitHub appends to squash subjects.

### Pull requests

- PR titles follow the commit-message convention above — they become the squash-merge subject.
- In the description: summarize the change and why it is needed, link any related issue, and record checks and results, including `npm run verify` or why it could not be completed. For bug fixes, include a regression check that fails before and passes after the fix, or explain why that proof is unavailable.
- Match further validation to the changed behaviour: include reproducible before/after evidence where applicable (screenshots/GIFs for UI changes), and state relevant untested platforms and outstanding manual acceptance checks. Documentation-only edits need relevant guidance/link checks; unrelated manual runtime checks are not required.

### Authoring GitHub content via `gh`

Pass PR/issue bodies and comments via file (`gh issue comment --body-file <path>`, `gh api -X PATCH … -F body=@<path>`). Inline shell interpolation can corrupt Markdown backticks. Keep paragraphs continuous and let GitHub wrap them.

## Fork workflow (`AoXIUy/token-monitor`)

### Repository topology and version lines

- `origin` is [AoXIUy/token-monitor](https://github.com/AoXIUy/token-monitor) (the maintained fork); `upstream` is [Javis603/token-monitor](https://github.com/Javis603/token-monitor) (the official upstream). The companion read-only Android client lives in [AoXIUy/token-monitor-For-Android](https://github.com/AoXIUy/token-monitor-For-Android) (sibling workspace `../token-monitor-For-Android`).
- Treat `upstream` as a **one-way sync** into `origin/main`. Never push fork branches or tags to `upstream` or open upstream PRs for fork changes unless the user explicitly asks.
- Fork versions (`v0.91.0` onward) advance monotonically on `origin` for both fork features and upstream merges, so the fork version stays strictly higher than official upstream tags. Never reset `package.json` or `worker/package.json` back to an official upstream tag's version during a merge. Keep the original MIT copyright notice.

### Syncing official upstream releases

1. Verify `git remote -v`, branch (`main`), and a clean worktree, then fetch both remotes and tags:
   ```bash
   git fetch upstream --tags
   git fetch origin --tags
   ```
2. Inspect the delta between the last merged upstream tag and the target official tag (`git log --oneline <prev-upstream-tag>..<target-upstream-tag>`), reviewing changes to `src/shared/`, Hub/Worker wire contracts, collectors, providers, and renderer surfaces.
3. Merge the official tag onto `main` with a merge commit (preserving upstream commit history):
   ```bash
   git merge --no-ff <target-upstream-tag> -m "chore(upstream): merge official vX.Y.Z"
   ```
4. Protect fork-owned files and extensions during conflict resolution:
   - `package.json`: keep the current fork `version` (until the release commit), `repository`/`homepage`/`bugs` pointing to `AoXIUy/token-monitor`, fork scripts (`mcp`, `dist:linux:arm64`, `dist:linux:appimage`, `dist:linux:appimage:arm64`), fork `build.files` (`src/mcp/**/*`, `plugins/quota-alerts/evaluator.cjs`, `skills/openclaw-token-monitor/**/*`), `build.publish` (`AoXIUy/token-monitor`), `build.win.verifyUpdateCodeSignature: false` (no SignPath `publisherName`), `build.linux` (`deb` target + `${arch}` artifactName + fork `maintainer`), and `build.appImage`.
   - `worker/package.json` and lockfiles: keep the fork version line; never hand-edit `worker/src/shared/`.
   - `src/shared/appUpdater.js`: preserve dynamic repo resolution from `package.json` → `repository.url`.
   - `.github/workflows/release.yml`, `.github/workflows/pages.yml` (`vars.DEPLOY_PAGES == 'true'` deploy gate), `.github/workflows/vendor-tokscale.yml` (`workflow_dispatch:` + native ARM64 verification), `scripts/ci/plan.js` (`macos-26-intel` general macOS test leg), `.github/RELEASE_TEMPLATE.md`, the fork summary banner in `README.md`, and `AGENTS.md`: preserve fork release and CI automation and guidance.
   - `scripts/hub-build-manifest.js`, `src/hub/server.js`, `src/electron/main.js`, `src/electron/preload.js`, `src/electron/renderer/*`, and `src/shared/providers/antigravity/*`: retain all fork subsystems (online conversations, live session rates, approval alerts, reports & MCP, AI analysis & OpenClaw bridge/provisioner, Antigravity Account Manager, `<root>/daemon/*.json` PID discovery, and `antigravity/sessionActivity.js`).
5. Run `npm run update:hub-build` once after all Hub/shared changes settle (updates `src/shared/hubBuildRegistry.json` and syncs `worker/src/shared/`). Confirm `npm run sync:worker && git diff --exit-code worker/src/shared` is clean.
6. Run `npm run verify`, `node scripts/ci/timezone-manifest.js --check` (regenerating with `--write` on Linux if exemptions drifted), and `git diff --check`. When plugin or Electron renderer surfaces changed, also run `npm run verify:plugins` or targeted UI verification scripts as appropriate.

### Fork GitHub Actions and PR workflow governance

- **GitHub Pages deployment gate:** `.github/workflows/pages.yml` keeps `build` and `site` documentation checks active on every matching push/PR, while gating `deploy` behind `vars.DEPLOY_PAGES == 'true'`. Repositories without GitHub Pages enabled show `build` succeeded and `deploy` skipped; only repositories that explicitly enable Pages and configure the repository variable `DEPLOY_PAGES=true` deploy the site.
- **macOS ARM64 runners and Intel fallback:** Preserve native `macos-26` ARM64 binary execution checks in `.github/workflows/vendor-tokscale.yml` (and keep `workflow_dispatch:` for manual re-runs) as well as native `mac-widget` verification in `.github/workflows/ci.yml`; Intel cross-packaging in `release.yml` cannot substitute for executing ARM64 binaries. Because GitHub-hosted macOS ARM64 capacity can starve queues, the general macOS Node test leg in `scripts/ci/plan.js` runs on `macos-26-intel` (protect this choice alongside `.github/workflows/pages.yml` and `.github/workflows/vendor-tokscale.yml` during upstream merges), and missing ARM64 jobs should be re-run on the latest commit once capacity recovers.
- **External PR approval protection and post-push checks:** Before running workflows on external PRs, review code and `.github/workflows/` diffs first and then approve via `Awaiting approval` → `Approve workflows to run`; keep approval protection enabled. After pushing to `main`, verify that all triggered GitHub Actions workflows (`CI`, `Pages`, `Vendored tokscale`, etc.) complete and pass rather than relying on local Linux runs alone for Windows/macOS acceptance.

### Desktop fork versioning and GitHub release procedure

Read `docs/releasing-fork.md` before preparing or repairing a release. This fork publishes unsigned **Windows x64** (`Token-Monitor-Setup-<version>.exe` installer + `Token-Monitor-<version>.exe` portable), **Linux amd64 / arm64** `.deb` (`Token-Monitor-<version>-amd64.deb` + `Token-Monitor-<version>-arm64.deb`), and **Linux x86_64 / arm64** `.AppImage` (`Token-Monitor-<version>-x86_64.AppImage` + `Token-Monitor-<version>-arm64.AppImage`). Apple Silicon builds ship as ad-hoc signed `Token-Monitor-<version>-arm64.dmg` and `.zip` with `latest-mac.yml`. Keep updates manual for these builds. The workflow uses no SignPath or Apple signing secrets. The Intel Mac runner tests its native scanner before installing locked arm64 dependencies for cross-packaging; Linux arm64 packages build and self-check natively on `ubuntu-24.04-arm`. Preserve the target checksum, architecture and signature checks in `docs/releasing-fork.md`.

1. Fetch `origin/main` and tags, inspect published GitHub Releases on `AoXIUy/token-monitor`, and pick the next unused stable `major.minor.patch` version (patch for fixes, minor for compatible features or upstream syncs). Never move or delete an existing tag or overwrite a published release.
2. Land feature/upstream-sync commits first, then prepare a dedicated release commit (`chore(release): prepare <version>`) updating these files together:
   - `package.json` and `package-lock.json` (`version`)
   - `worker/package.json` and `worker/package-lock.json` (kept aligned with root `version`; product version is excluded from the Worker build hash)
   - `README.md` (update the fork banner link to the new release notes)
   - `docs/releases/<version>.md` (reviewed EN + ZH notes containing `<!-- app-update-notes:en:start/end -->` and `<!-- app-update-notes:zh:start/end -->` blocks and `AoXIUy/token-monitor` download links)
   - `.github/RELEASE_TEMPLATE.md` (update download links, `Full Changelog` range `v<prev>...v<version>`, and all 5 localized `app-update-notes` blocks so `appUpdater.test.js` and `releaseArtifactNames.test.js` pass)
3. Run `npm run verify` and `git diff --check`, commit, and push `main`.
4. Trigger **exactly one** release route: **Actions → Release → Run workflow → main** (`workflow_dispatch`), or create and push the matching `v<version>` tag at that exact commit. Manual releases must run from `main`.
5. Wait for `.github/workflows/release.yml` to finish. It verifies version/tag/notes and runs `npm run verify` on Node 22 & 24, bundles vendored `tokscale`, builds Windows x64, Linux x64 `.deb`/`.AppImage`, Linux arm64 `.deb`/`.AppImage` (natively on `ubuntu-24.04-arm`), and macOS arm64 on separate runners (isolating Debian `package-type` from AppImage), merges `latest-linux.yml` and `latest-linux-arm64.yml` via `scripts/merge-linux-updater-metadata.js`, verifies Mac bundles with `scripts/verify-macos-arm64.sh` and Linux arm64 bundles with `scripts/verify-linux-arm64.sh`, checks unsigned Windows executables, Debian package identity, packaged `app-update.yml`/`app.asar` updater repo (`AoXIUy/token-monitor`), and artifact names, generates `SHA256SUMS` and `release-metadata.json`, uploads everything to a source-matched draft, verifies every asset size, and publishes as latest.
6. After publication, verify the public release page and assets: tag, `release-metadata.json` commit SHA, `SHA256SUMS`, `latest.yml` / `latest-linux.yml` / `latest-linux-arm64.yml` / `latest-mac.yml`, and downloadable installers. Static/CI checks do not replace real Windows/Linux/macOS desktop acceptance when UI/OS behavior changed.

### Coordinating with the Android client (`AoXIUy/token-monitor-For-Android`)

- Whenever this repo merges an official upstream tag or adds/modifies read-only Hub endpoints (`GET /api/stats`, `/api/subscriptions`, `/api/sync/settings/*`, `/api/session-conversations`, `/api/approval-alerts`, `/api/reports*`, `/api/antigravity-manager`) or shared calculation modules under `src/shared/`, assess the follow-up adaptation needed in `../token-monitor-For-Android`.
- Keep shared display/calculation modules consumed by Android (`clientCatalog.js`, `compactTokens.js`, `currency.js`, `deviceKind.js`, `limits/balanceDisplay.js`, `limits/windowLabels.js`, `limits/windowText.js`, `limits/historyModel.js`, `sessionActivityProviders.js`, `sessionLive.js`, `sessionRealtime.js`) free of Node/Electron built-ins and compatible with both browser globals and CommonJS.
- Preserve backward compatibility on Hub read endpoints and keep the Android boundary strictly read-only (`GET`-only, zero raw secrets or write mutations); optional fork endpoints must degrade cleanly (such as HTTP `404` on older Hubs or Cloudflare Worker).
