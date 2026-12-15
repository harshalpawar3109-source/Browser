// The "npm start" pre-flight check (scripts/check-setup.js): passes on a good install, and explains, instead of
// letting Electron crash, when packages are missing or Node.js is too old.
const { test, expect } = require('@playwright/test');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'check-setup.js');

// Builds a throwaway project: a package.json plus fake node_modules entries for the names given.
function fakeProject(pkg, installed) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-setup-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.copyFileSync(SCRIPT, path.join(dir, 'scripts', 'check-setup.js'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg));
  for (const name of installed) {
    fs.mkdirSync(path.join(dir, 'node_modules', name), { recursive: true });
    fs.writeFileSync(path.join(dir, 'node_modules', name, 'package.json'), '{}');
  }
  return dir;
}
const run = (dir) => spawnSync(process.execPath, [path.join(dir, 'scripts', 'check-setup.js')], { encoding: 'utf8' });

test('passes on this checkout, which is fully installed', () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  expect(r.status).toBe(0);
  expect(r.stderr).toBe('');
});

test('names every missing package and tells you to run npm install', () => {
  const dir = fakeProject({ engines: { node: '>=1.0.0' }, dependencies: { zod: '1', '@anthropic-ai/sdk': '1' } }, ['zod']);
  const r = run(dir);
  expect(r.status).toBe(1);
  expect(r.stderr).toContain('@anthropic-ai/sdk, electron');
  expect(r.stderr).not.toContain('zod');
  expect(r.stderr).toContain('npm install');
});

test('rejects a Node.js older than engines.node, at the boundary', () => {
  const [maj, min, pat] = process.versions.node.split('.').map(Number);
  const deps = { dependencies: {} };
  const ok = fakeProject({ ...deps, engines: { node: `>=${maj}.${min}.${pat}` } }, ['electron']); // exactly equal: fine
  expect(run(ok).status).toBe(0);
  const tooNew = fakeProject({ ...deps, engines: { node: `>=${maj}.${min}.${pat + 1}` } }, ['electron']); // one patch above
  const r = run(tooNew);
  expect(r.status).toBe(1);
  expect(r.stderr).toContain(`Node.js ${process.versions.node} is too old`);
});
