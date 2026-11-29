// Checks the package as npm would publish it, not the working tree: what is in
// the tarball, that every entry point named in package.json is there, that the
// built entries still carry the client directive, and that the published types
// do not reach into Monaco's internals. Run after `npm run build`.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const problems = [];

const [packed] = JSON.parse(
  execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
);
const files = packed.files.map((file) => file.path).sort();

const allowed = /^(dist\/[^/]+|package\.json|README\.md|LICENSE)$/;
for (const file of files) {
  if (!allowed.test(file)) problems.push(`unexpected file in the tarball: ${file}`);
}

for (const field of ['main', 'module', 'types']) {
  if (!files.includes(pkg[field])) problems.push(`"${field}" points to ${pkg[field]}, which is not packed`);
}

for (const entry of [pkg.main, pkg.module]) {
  const source = readFileSync(new URL(`../${entry}`, import.meta.url), 'utf8');
  if (!/^(['"])use client\1;/.test(source)) {
    problems.push(`${entry} does not start with the 'use client' directive`);
  }
}

for (const file of files.filter((file) => /\.d\.m?ts$/.test(file))) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  if (/from\s+['"]monaco-editor\//.test(source)) {
    problems.push(`${file} imports a deep monaco-editor path; only the bare package resolves everywhere`);
  }
  // `React.JSX` exists only in @types/react >= 18.2: a component whose return
  // type is left to inference gets it, and older React typings then fail
  if (/\bJSX\.Element\b/.test(source)) {
    problems.push(`${file} mentions JSX.Element; annotate the component with ReactElement instead`);
  }
}

if (problems.length) {
  console.error(problems.map((problem) => `✗ ${problem}`).join('\n'));
  process.exit(1);
}

console.log(`package ok: ${files.length} files, ${packed.size} bytes packed\n${files.join('\n')}`);
