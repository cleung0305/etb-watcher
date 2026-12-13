#!/bin/bash
# Exercise the packaged extension without requiring macOS or Safari.
set -euo pipefail
cd "$(dirname "$0")/.."
bash -n safari/build.sh
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
python3 safari/stage.py "$work/Web"
for file in "$work"/Web/*.js; do node --check "$file"; done
node - "$work/Web" <<'JS'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const root = require('./manifest.json');
process.chdir(process.argv[2]);
const manifest = JSON.parse(fs.readFileSync('manifest.json'));
assert.equal(manifest.version, root.version);
assert.equal(manifest.background.persistent, false);
assert.deepEqual(manifest.background.scripts, [root.background.service_worker]);
assert(!manifest.permissions.includes('notifications'));
for (const page of [manifest.options_page, manifest.action.default_popup, 'alert.html']) {
  for (const [, file] of fs.readFileSync(page, 'utf8').matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert(fs.existsSync(file), file);
  }
}
const state = {};
let receive;
const chrome = {
  storage: { local: {set: async patch => Object.assign(state, patch)} },
  runtime: {
    onInstalled: {addListener() {}},
    onMessage: {addListener(handler) { receive = handler; }},
  },
};
vm.runInNewContext(fs.readFileSync(manifest.background.scripts[0], 'utf8'), {chrome});
async function verifyAlerts() {
  for (const type of ['ALERT_START', 'ALERT_ACK']) {
    const response = await new Promise(resolve => receive({type}, {}, resolve));
    assert(response.ok, response.error);
    assert.equal(state.alertActive, type === 'ALERT_START');
  }
}
verifyAlerts().then(() => console.log('Safari staging and alert checks passed'));
JS
