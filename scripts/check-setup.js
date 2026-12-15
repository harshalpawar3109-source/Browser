#!/usr/bin/env node
// Runs before "npm start" (as the prestart script). Catches the two setup mistakes that otherwise end in a
// confusing Electron error: a Node.js that is too old, and new packages that were never installed after pulling
// an update. Kept to plain ES5-era Node APIs so it can still explain itself on an old Node.
'use strict';
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
var pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
var problems = [];

var want = ((pkg.engines && pkg.engines.node) || '').replace(/^>=\s*/, '');
if (want) {
  var have = process.versions.node.split('.').map(Number);
  var need = want.split('.').map(Number);
  var tooOld = false;
  for (var i = 0; i < 3; i++) {
    if ((have[i] || 0) !== (need[i] || 0)) { tooOld = (have[i] || 0) < (need[i] || 0); break; }
  }
  if (tooOld) problems.push('Node.js ' + process.versions.node + ' is too old: Aura needs ' + want + ' or newer. Install the current LTS from https://nodejs.org, then run "npm install" again.');
}

var names = Object.keys(pkg.dependencies || {}).concat(['electron']);
var missing = names.filter(function (name) {
  return !fs.existsSync(path.join(root, 'node_modules', name, 'package.json'));
});
if (missing.length) {
  problems.push('Some packages Aura needs are not installed (' + missing.join(', ') + '). This happens after pulling an update. Run "npm install" in this folder, then "npm start" again.');
}

if (problems.length) {
  console.error('\nAura can\'t start yet:\n');
  problems.forEach(function (p) { console.error('  - ' + p); });
  console.error('');
  process.exit(1);
}
