'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { MacUpdater } = require('electron-updater');

const rootPackage = require('../../package.json');
const {
  referencedArtifactNames,
  verifyUpdaterArtifactNames
} = require('../../scripts/verify-updater-artifact-names');
const { mergeMacUpdaterMetadata, mergeMacUpdaterMetadataFiles } = require('../../scripts/merge-mac-updater-metadata');
const { resolveElectronVersionOverride } = require('../../scripts/electron-builder-version');
const { extractReleaseNotes } = require('../../src/shared/appUpdater');
const { MAC_APP_MIN_DARWIN_VERSION } = require('../../src/shared/macSystemRequirements');

function macUpdaterMetadata(version, arch) {
  return [
    `version: ${version}`,
    'files:',
    `  - url: Token-Monitor-${version}-${arch}.zip`,
    `    sha512: ${arch}-zip-hash`,
    '    size: 100',
    `path: Token-Monitor-${version}-${arch}.zip`,
    `sha512: ${arch}-zip-hash`,
    "releaseDate: '2026-07-21T00:00:00.000Z'",
    'releaseNotes: |',
    '  <!-- app-update-notes:en:start -->',
    '  ### Fixed',
    `  - ${arch} release notes survive metadata processing.`,
    '  <!-- app-update-notes:en:end -->',
    ''
  ].join('\n');
}

test('release artifact templates use GitHub-safe names', () => {
  const patterns = [
    rootPackage.build.mac.artifactName,
    rootPackage.build.linux.artifactName,
    rootPackage.build.appImage.artifactName,
    rootPackage.build.nsis.artifactName,
    rootPackage.build.portable.artifactName
  ];
  assert.deepEqual(patterns, [
    'Token-Monitor-${version}-${arch}.${ext}',
    'Token-Monitor-${version}-${arch}.${ext}',
    'Token-Monitor-${version}-${arch}.${ext}',
    'Token-Monitor-Setup-${version}.${ext}',
    'Token-Monitor-${version}.${ext}'
  ]);
  for (const pattern of patterns) assert.doesNotMatch(pattern, /\s/);
});

test('release body template carries every localized release-note section', () => {
  const releaseTemplate = fs.readFileSync(
    path.join(__dirname, '..', '..', '.github', 'RELEASE_TEMPLATE.md'),
    'utf8'
  );
  const notes = extractReleaseNotes(releaseTemplate);
  assert.deepEqual(Object.keys(notes), ['en', 'zh', 'zh-TW', 'ko', 'ja']);
  for (const locale of Object.keys(notes)) {
    assert.ok(notes[locale].length > 0, `${locale} has no release-note groups`);
    assert.ok(notes[locale].every((group) => group.items.length > 0), `${locale} has an empty release-note group`);
  }
});

test('release builds Windows x64, separate x64/arm64 Debian and AppImage packages and Apple Silicon', () => {
  const { load } = require('js-yaml');
  const workflow = load(fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', 'release.yml'), 'utf8'));
  const matrix = workflow.jobs.build.strategy.matrix.include;
  assert.deepEqual(matrix.map(({ target }) => target), [
    'win', 'linux', 'linux-appimage', 'linux-arm64', 'linux-appimage-arm64', 'mac-arm64'
  ]);
  assert.deepEqual(rootPackage.build.linux.target, [{ target: 'deb', arch: ['x64'] }]);
  assert.deepEqual(rootPackage.build.win.target, [
    { target: 'nsis', arch: ['x64'] }, { target: 'portable', arch: ['x64'] }
  ]);
  assert.match(matrix.find(({ target }) => target === 'linux').artifact_path, /dist\/\*\.deb/);
  assert.match(matrix.find(({ target }) => target === 'linux-appimage').artifact_path, /dist\/\*\.AppImage/);
  assert.match(rootPackage.scripts['dist:linux:appimage'], /--linux AppImage --x64 --publish never/);
  const linuxArm64 = matrix.find(({ target }) => target === 'linux-arm64');
  assert.equal(linuxArm64.os, 'ubuntu-24.04-arm');
  assert.equal(linuxArm64.dist_script, 'dist:linux:arm64');
  assert.match(linuxArm64.artifact_path, /dist\/\*-arm64\.deb/);
  assert.match(linuxArm64.artifact_path, /dist\/latest-linux-arm64\.yml/);
  assert.match(rootPackage.scripts['dist:linux:arm64'], /--platform=linux-arm64 .*--linux deb --arm64 --publish never/);
  const linuxAppImageArm64 = matrix.find(({ target }) => target === 'linux-appimage-arm64');
  assert.equal(linuxAppImageArm64.os, 'ubuntu-24.04-arm');
  assert.equal(linuxAppImageArm64.dist_script, 'dist:linux:appimage:arm64');
  assert.match(linuxAppImageArm64.artifact_path, /dist\/\*-arm64\.AppImage/);
  assert.match(linuxAppImageArm64.artifact_path, /dist\/latest-linux-arm64\.yml/);
  assert.match(rootPackage.scripts['dist:linux:appimage:arm64'], /--platform=linux-arm64 .*--linux AppImage --arm64 --publish never/);
  const linuxArm64Verify = workflow.jobs.build.steps.find(step => step.name === 'Verify Linux arm64 package and native binaries');
  assert.ok(linuxArm64Verify && linuxArm64Verify.run.includes('bash scripts/verify-linux-arm64.sh'));
  const mac = matrix.find(({ target }) => target === 'mac-arm64');
  assert.match(mac.os, /^macos-\d+-intel$/);
  assert.equal(mac.dist_script, 'dist:mac');
  assert.match(rootPackage.scripts[mac.dist_script], /--platform=darwin-arm64 .*--mac --arm64 --publish never/);
  assert.deepEqual(mac.artifact_path.trim().split('\n'), [
    'dist/*-arm64.dmg', 'dist/*-arm64.zip', 'dist/latest-mac.yml', 'dist/*-arm64.zip.blockmap'
  ]);
  const macBuild = workflow.jobs.build.steps.find(step => step.if === "matrix.target == 'mac-arm64'");
  assert.equal(macBuild.env.TOKEN_MONITOR_MAC_ADHOC, '1');
  assert.match(macBuild.run, /npm ci --cpu=arm64 --ignore-scripts[\s\S]+--config.npmRebuild=false/);
  assert.ok(macBuild.run.includes('bash scripts/verify-macos-arm64.sh'));
  assert.equal(workflow.jobs.release.steps.find(step => step.name === 'Upload complete release assets to draft').with.files, 'release-artifacts/*');

  const releaseTemplate = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'RELEASE_TEMPLATE.md'), 'utf8');
  const fullChangelogSummaries = releaseTemplate
    .split('\n')
    .filter((line) => line.startsWith('<summary><strong>Full Changelog:</strong>'));
  assert.equal(fullChangelogSummaries.length, 1);
  assert.match(fullChangelogSummaries[0], />v\d+\.\d+\.\d+\.\.\.v\d+\.\d+\.\d+<\/a>/);
  assert.match(fullChangelogSummaries[0], /https:\/\/github\.com\/AoXIUy\/token-monitor\/compare\/v\d+\.\d+\.\d+\.\.\.v\d+\.\d+\.\d+/);
  assert.ok(fullChangelogSummaries[0].includes(`v${rootPackage.version}`));
  assert.match(releaseTemplate, /---\s*<details>\s*<summary>繁體中文 · 한국어 · 日本語<\/summary>/);
  // The updater reads a bounded prefix of the rendered feed entry, so the
  // generated changelog goes last, after every translated section.
  assert.match(
    releaseTemplate,
    /<!-- app-update-notes:ja:end -->[\s\S]*<\/details>\s*<\/details>\s*<details>\s*<summary><strong>Full Changelog:<\/strong> <a href="[^"]+">v\d+\.\d+\.\d+\.\.\.v\d+\.\d+\.\d+<\/a><\/summary>\s*<!-- github-generated-release-notes -->\s*<\/details>\s*$/
  );
});

test('release workflow uses the package Electron version on every platform', () => {
  assert.equal(rootPackage.devDependencies.electron, '45.8.2');
  assert.match(
    rootPackage.scripts['dist:linux'],
    /^npm run ensure:tokscale -- --platform=linux-x64 && electron-builder --config scripts\/electron-builder\.config\.js --linux --x64 --publish never$/
  );
  assert.equal(resolveElectronVersionOverride({}), undefined);
  assert.equal(
    resolveElectronVersionOverride({
      TOKEN_MONITOR_ELECTRON_TARGET: 'linux',
      TOKEN_MONITOR_LINUX_ELECTRON_VERSION: '43.2.0'
    }),
    '43.2.0'
  );
  assert.throws(
    () => resolveElectronVersionOverride({ TOKEN_MONITOR_LINUX_ELECTRON_VERSION: '43.2.0' }),
    /only valid for a Linux build/
  );
  const defaultConfig = execFileSync(
    process.execPath,
    ['-e', "process.stdout.write(String(require('./scripts/electron-builder.config.js').electronVersion || ''))"],
    {
      cwd: path.join(__dirname, '..', '..'),
      env: {
        ...process.env,
        TOKEN_MONITOR_ELECTRON_TARGET: '',
        TOKEN_MONITOR_LINUX_ELECTRON_VERSION: ''
      }
    }
  ).toString();
  assert.equal(defaultConfig, '');
  const configWithLinuxOverride = execFileSync(
    process.execPath,
    ['-e', "process.stdout.write(String(require('./scripts/electron-builder.config.js').electronVersion || ''))"],
    {
      cwd: path.join(__dirname, '..', '..'),
      env: {
        ...process.env,
        TOKEN_MONITOR_ELECTRON_TARGET: 'linux',
        TOKEN_MONITOR_LINUX_ELECTRON_VERSION: '43.2.0'
      }
    }
  ).toString();
  assert.equal(configWithLinuxOverride, '43.2.0');
  assert.throws(
    () => resolveElectronVersionOverride({
      TOKEN_MONITOR_ELECTRON_TARGET: 'linux',
      TOKEN_MONITOR_LINUX_ELECTRON_VERSION: '43.2'
    }),
    /must be an exact semver version/
  );

  const workflow = fs.readFileSync(path.join(__dirname, '..', '..', '.github', 'workflows', 'release.yml'), 'utf8');
  assert.doesNotMatch(workflow, /TOKEN_MONITOR_LINUX_ELECTRON_VERSION\s*[:=]/);
  assert.match(workflow, /- name: Verify Electron packaging version\s+run: \|\s+node -e /);
  assert.match(workflow, /require\('\.\/scripts\/electron-builder\.config\.js'\)/);
  assert.match(workflow, /npm run \$\{\{ matrix\.dist_script \}\}/);
});

test('release icons use source assets without the legacy generator', () => {
  const projectRoot = path.join(__dirname, '..', '..');
  const iconSources = new Set([
    rootPackage.build.mac.icon,
    rootPackage.build.win.icon,
    rootPackage.build.linux.icon
  ]);

  for (const iconSource of iconSources) {
    assert.ok(fs.existsSync(path.join(projectRoot, iconSource)), `missing release icon source: ${iconSource}`);
  }
  assert.equal(rootPackage.scripts.icons, undefined);
  assert.equal(rootPackage.devDependencies['electron-icon-builder'], undefined);
});

test('extracts updater artifact names from url and path fields', () => {
  const names = referencedArtifactNames([
    'files:',
    '  - url: Token-Monitor-0.25.0-arm64.zip',
    'path: "Token-Monitor-0.25.0-arm64.zip"',
    "  - url: 'https://example.com/Token-Monitor-0.25.0-arm64.dmg'"
  ].join('\n'));
  assert.deepEqual(names, [
    'Token-Monitor-0.25.0-arm64.zip',
    'Token-Monitor-0.25.0-arm64.dmg'
  ]);
});

test('fails when updater metadata references an asset that will not be uploaded', (t) => {
  const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-release-'));
  t.after(() => fs.rmSync(distDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(distDir, 'latest-mac.yml'), [
    'version: 0.25.0',
    'files:',
    '  - url: Token-Monitor-0.25.0-arm64.zip',
    'path: Token-Monitor-0.25.0-arm64.zip'
  ].join('\n'));

  assert.throws(
    () => verifyUpdaterArtifactNames(distDir),
    /latest-mac\.yml -> Token-Monitor-0\.25\.0-arm64\.zip/
  );

  fs.writeFileSync(path.join(distDir, 'Token-Monitor-0.25.0-arm64.zip'), 'artifact');
  assert.deepEqual(verifyUpdaterArtifactNames(distDir), {
    metadataFiles: ['latest-mac.yml']
  });
});

test('merges arm64 and x64 ZIPs into one architecture-aware mac updater feed', () => {
  const version = '0.33.0';
  const merged = mergeMacUpdaterMetadata(
    macUpdaterMetadata(version, 'arm64'),
    macUpdaterMetadata(version, 'x64')
  );
  assert.deepEqual(referencedArtifactNames(merged), [
    `Token-Monitor-${version}-arm64.zip`,
    `Token-Monitor-${version}-x64.zip`
  ]);
  assert.match(merged, new RegExp(`^path: Token-Monitor-${version}-arm64\\.zip$`, 'm'));
  assert.match(merged, /^sha512: arm64-zip-hash$/m);
  assert.match(merged, new RegExp(`^minimumSystemVersion: ${MAC_APP_MIN_DARWIN_VERSION.replaceAll('.', '\\.')}$`, 'm'));
  assert.equal((merged.match(/^minimumSystemVersion:/gm) || []).length, 1);
  assert.match(merged, /arm64 release notes survive metadata processing/);
  assert.doesNotMatch(merged, /x64 release notes survive metadata processing/);

  const files = referencedArtifactNames(merged).map((fileName) => ({
    url: new URL(`https://release.invalid/${fileName}`),
    info: { url: fileName }
  }));
  assert.deepEqual(
    MacUpdater.filterFilesForArch(files, true).map((file) => path.basename(file.url.pathname)),
    [`Token-Monitor-${version}-arm64.zip`]
  );
  assert.deepEqual(
    MacUpdater.filterFilesForArch(files, false).map((file) => path.basename(file.url.pathname)),
    [`Token-Monitor-${version}-x64.zip`]
  );
});

test('requires both staged DMGs and ZIP blockmaps outside the mac updater feed', (t) => {
  const version = '0.33.0';
  const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'token-monitor-mac-release-'));
  t.after(() => fs.rmSync(distDir, { recursive: true, force: true }));
  const [arm64Path, x64Path] = ['arm64', 'x64'].map((arch) => {
    const metadataPath = path.join(distDir, `${arch}.yml`);
    fs.writeFileSync(metadataPath, macUpdaterMetadata(version, arch));
    const artifact = path.join(distDir, `Token-Monitor-${version}-${arch}`);
    for (const extension of ['.zip', '.zip.blockmap', '.dmg']) {
      fs.writeFileSync(artifact + extension, 'artifact');
    }
    return metadataPath;
  });
  const mergedPath = path.join(distDir, 'latest-mac.yml');
  for (const missing of ['arm64.dmg', 'x64.dmg', 'arm64.zip.blockmap', 'x64.zip.blockmap']) {
    const artifact = path.join(distDir, `Token-Monitor-${version}-${missing}`);
    fs.rmSync(artifact);
    assert.throws(() => mergeMacUpdaterMetadataFiles(mergedPath, arm64Path, x64Path), /Missing staged Mac release artifact/);
    fs.writeFileSync(artifact, 'artifact');
  }
  assert.equal(mergeMacUpdaterMetadataFiles(mergedPath, arm64Path, x64Path), mergedPath);
  assert.deepEqual(verifyUpdaterArtifactNames(distDir), {
    metadataFiles: ['latest-mac.yml']
  });
});

test('rejects mismatched or mislabelled mac updater metadata', () => {
  assert.throws(
    () => mergeMacUpdaterMetadata(
      macUpdaterMetadata('0.33.0', 'arm64').replace(
        '    size: 100',
        '    size: 100\n  - url: Token-Monitor-0.33.0-arm64.dmg\n    sha512: dmg-hash\n    size: 200'
      ),
      macUpdaterMetadata('0.33.0', 'x64')
    ),
    /must contain exactly one arm64 ZIP artifact/
  );
  assert.throws(
    () => mergeMacUpdaterMetadata(
      macUpdaterMetadata('0.33.0', 'arm64'),
      macUpdaterMetadata('0.33.1', 'x64')
    ),
    /versions differ/
  );
  assert.throws(
    () => mergeMacUpdaterMetadata(
      macUpdaterMetadata('0.33.0', 'x64'),
      macUpdaterMetadata('0.33.0', 'arm64')
    ),
    /expected only arm64 artifacts/
  );
  assert.throws(
    () => mergeMacUpdaterMetadata(
      macUpdaterMetadata('0.33.0', 'arm64').replace(
        'files:',
        'minimumSystemVersion: 23.0.0\nfiles:'
      ),
      macUpdaterMetadata('0.33.0', 'x64')
    ),
    /does not match release policy/
  );
  assert.throws(
    () => mergeMacUpdaterMetadata(
      macUpdaterMetadata('0.33.0', 'arm64').replace(
        'files:',
        'minimumSystemVersion:\nfiles:'
      ),
      macUpdaterMetadata('0.33.0', 'x64')
    ),
    /empty top-level minimumSystemVersion/
  );
});

test('rejects stale or missing top-level mac updater paths', () => {
  const version = '0.33.0';
  const arm64Metadata = macUpdaterMetadata(version, 'arm64');
  const x64Metadata = macUpdaterMetadata(version, 'x64');

  assert.throws(
    () => mergeMacUpdaterMetadata(
      arm64Metadata.replace(
        `path: Token-Monitor-${version}-arm64.zip`,
        `path: Token-Monitor-${version}-x64.zip`
      ),
      x64Metadata
    ),
    /arm64 metadata path Token-Monitor-0\.33\.0-x64\.zip does not reference an arm64 artifact/
  );
  assert.throws(
    () => mergeMacUpdaterMetadata(
      arm64Metadata.replace(
        `path: Token-Monitor-${version}-arm64.zip`,
        `path: Other-Monitor-${version}-arm64.zip`
      ),
      x64Metadata
    ),
    /arm64 metadata path Other-Monitor-0\.33\.0-arm64\.zip is not present in its files list/
  );
  assert.throws(
    () => mergeMacUpdaterMetadata(
      arm64Metadata.replace(
        `path: Token-Monitor-${version}-arm64.zip`,
        `path: Token-Monitor-${version}-arm64.dmg`
      ),
      x64Metadata
    ),
    /arm64 metadata path Token-Monitor-0\.33\.0-arm64\.dmg is not a zip artifact/
  );
  assert.throws(
    () => mergeMacUpdaterMetadata(
      arm64Metadata.replace(`path: Token-Monitor-${version}-arm64.zip\n`, ''),
      x64Metadata
    ),
    /arm64 metadata must have exactly one top-level path/
  );
});
