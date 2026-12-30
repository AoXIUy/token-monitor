'use strict';

const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');

function parseMetadata(contents, extension) {
  const info = yaml.load(contents);
  if (!info || typeof info.version !== 'string' || !Array.isArray(info.files) || info.files.length === 0) {
    throw new Error(`Invalid ${extension} updater metadata`);
  }
  for (const file of info.files) {
    if (typeof file.url !== 'string' || path.posix.basename(file.url) !== file.url
      || !file.url.endsWith(`.${extension}`) || typeof file.sha512 !== 'string'
      || !Number.isSafeInteger(file.size) || file.size <= 0) {
      throw new Error(`Invalid ${extension} updater file`);
    }
  }
  const primary = info.files.find(file => file.url === info.path);
  if (!primary || primary.sha512 !== info.sha512) throw new Error(`Inconsistent ${extension} updater path or hash`);
  return info;
}

function linuxArchForFile(url, extension) {
  if (url.endsWith(`-arm64.${extension}`)) return 'arm64';
  if (extension === 'AppImage' && url.endsWith('-x86_64.AppImage')) return 'x64';
  if (extension === 'deb' && url.endsWith('-amd64.deb')) return 'x64';
  return 'unknown';
}

function resolveFeedArch(info, extension) {
  const arches = new Set(info.files.map(file => linuxArchForFile(file.url, extension)));
  if (arches.size !== 1 || arches.has('unknown')) {
    throw new Error(`Unsupported or mixed ${extension} updater architecture`);
  }
  return [...arches][0];
}

function mergeLinuxUpdaterMetadata(appImageContents, debianContents) {
  const image = parseMetadata(appImageContents, 'AppImage');
  const debian = parseMetadata(debianContents, 'deb');
  if (image.version !== debian.version) throw new Error('Linux updater versions differ');
  const imageArch = resolveFeedArch(image, 'AppImage');
  const debianArch = resolveFeedArch(debian, 'deb');
  if (imageArch !== debianArch) throw new Error('Linux updater architectures differ');
  const files = [...image.files, ...debian.files];
  if (new Set(files.map(file => file.url)).size !== files.length) throw new Error('Duplicate Linux updater files');
  // AppImage remains the legacy primary; current updaters select their own file
  // type from files. Build separately so Debian's package-type never enters it.
  return yaml.dump({ ...image, files }, { lineWidth: -1 });
}

if (require.main === module) {
  const [output, image, debian] = process.argv.slice(2);
  if (!output || !image || !debian) throw new Error('Usage: merge-linux-updater-metadata <output> <AppImage.yml> <deb.yml>');
  const contents = mergeLinuxUpdaterMetadata(fs.readFileSync(image, 'utf8'), fs.readFileSync(debian, 'utf8'));
  const parsed = yaml.load(contents);
  if (parsed.version !== require('../package.json').version) throw new Error('Linux metadata version differs from source');
  const baseName = path.basename(output);
  const feedArch = resolveFeedArch({ files: parsed.files.filter(file => file.url.endsWith('.AppImage')) }, 'AppImage');
  if (baseName === 'latest-linux-arm64.yml' && feedArch !== 'arm64') {
    throw new Error('latest-linux-arm64.yml must reference arm64 artifacts');
  }
  if (baseName === 'latest-linux.yml' && feedArch !== 'x64') {
    throw new Error('latest-linux.yml must reference x64 artifacts');
  }
  fs.writeFileSync(output, contents);
}

module.exports = { mergeLinuxUpdaterMetadata };
