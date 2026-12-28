/*
 * Gathers the docs of this repo in .techdocs/, as the source of its TechDocs site:
 * the guides in docs/, and the READMEs and their images. See docs/techdocs.md.
 *
 *   yarn docs:build
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, '.techdocs');
const github = 'https://github.com/beverts312/backstage-v2';
const { posix } = path;

// New files count before they are added to git, to be able to check them.
const files = new Set(
  execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: root, maxBuffer: 64 * 1024 * 1024 },
  )
    .toString()
    .split('\0')
    .filter(file => file && fs.existsSync(path.join(root, file))),
);

const isMarkdown = file => file.endsWith('.md');
const isImage = file => /\.(png|jpe?g|gif|svg|webp)$/.test(file);
const isPackageDoc = file =>
  // Not plugins/README.md or packages/README.md, which are only about the folder.
  /^((plugins|packages)\/[^/]+|temporal)\//.test(file) &&
  ((isMarkdown(file) && posix.basename(file) !== 'CHANGELOG.md') ||
    (isImage(file) && file.includes('/docs/')));

/** Path in the repo -> path in the site. */
const pages = new Map([
  // docs/index.md is the home page, and MkDocs would use README.md for that too.
  ['README.md', 'repository.md'],
  ...[...files]
    .filter(file => file.startsWith('docs/'))
    .map(file => [file, posix.relative('docs', file)]),
  ...[...files].filter(isPackageDoc).map(file => [file, file]),
]);

const problems = [];

function rewriteLink(target, file) {
  if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target)) return target;
  const [, link, anchor] = target.match(/^([^#]*)(#.*)?$/);
  const linked = posix
    .normalize(posix.join(posix.dirname(file), decodeURI(link)))
    .replace(/\/$/, '');

  const readme = posix.join(linked, 'README.md');
  const page = pages.get(linked) ?? pages.get(readme);
  if (page) {
    const from = posix.dirname(pages.get(file));
    return posix.relative(from, page) + (anchor ?? '');
  }
  if (files.has(linked)) {
    return `${github}/blob/main/${linked}${anchor ?? ''}`;
  }
  if ([...files].some(other => other.startsWith(`${linked}/`))) {
    return `${github}/tree/main/${linked}${anchor ?? ''}`;
  }
  problems.push(`${file}: ${target}`);
  return target;
}

function rewriteLinks(markdown, file) {
  let fence;
  return markdown
    .split('\n')
    .map(line => {
      const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
      if (marker) {
        if (!fence) fence = marker;
        else if (marker.startsWith(fence)) fence = undefined;
        return line;
      }
      if (fence) return line;
      // Inline code stays as it is, unless it is the text of a link.
      return line
        .replace(
          /(\]\()([^)\s]+)((?:\s+"[^"]*")?\))/g,
          (_, open, target, close) => open + rewriteLink(target, file) + close,
        )
        .replace(
          /^(\s*\[[^\]]+\]:\s+)(\S+)/,
          (_, open, target) => open + rewriteLink(target, file),
        );
    })
    .join('\n');
}

fs.rmSync(outDir, { recursive: true, force: true });
for (const [file, page] of pages) {
  const target = path.join(outDir, 'docs', page);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (isMarkdown(file)) {
    const markdown = fs.readFileSync(path.join(root, file), 'utf8');
    fs.writeFileSync(target, rewriteLinks(markdown, file));
  } else {
    fs.copyFileSync(path.join(root, file), target);
  }
}

/** The nav of a folder: a page for each package, with its other docs below it. */
function navSection(title, folder) {
  const lines = [`  - ${title}:`];
  const packages = new Map();
  for (const page of [...pages.values()].filter(isMarkdown).sort()) {
    const [top, name, ...rest] = page.split('/');
    if (top !== folder || rest.length === 0) continue;
    packages.set(name, [...(packages.get(name) ?? []), page]);
  }
  for (const [name, docs] of [...packages].sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    if (docs.length === 1) {
      lines.push(`      - ${name}: ${docs[0]}`);
      continue;
    }
    lines.push(`      - ${name}:`);
    for (const page of docs) {
      const isReadme = posix.basename(page) === 'README.md';
      const label = isReadme
        ? 'Overview'
        : posix.basename(page, '.md').replace(/-/g, ' ');
      lines.push(`          - ${label}: ${page}`);
    }
  }
  return lines;
}

const nav = [
  '  - Repository: repository.md',
  ...navSection('Plugins', 'plugins'),
  ...navSection('Packages', 'packages'),
  '  - Temporal: temporal/README.md',
];
const config = fs.readFileSync(path.join(root, 'mkdocs.yml'), 'utf8').trimEnd();
fs.writeFileSync(
  path.join(outDir, 'mkdocs.yml'),
  `${config}\n${nav.join('\n')}\n`,
);

if (problems.length > 0) {
  console.error(`Links to files that don't exist:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
const count = [...pages.keys()].filter(isMarkdown).length;
console.log(`Wrote ${count} pages to .techdocs/`);
