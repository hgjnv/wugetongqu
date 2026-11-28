const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const configHome = path.join(root, '.wrangler-config');
const entry = path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
fs.mkdirSync(configHome, { recursive: true });

const result = spawnSync(process.execPath, [entry, ...process.argv.slice(2)], {
  cwd: root,
  env: { ...process.env, XDG_CONFIG_HOME: configHome },
  stdio: 'inherit',
  windowsHide: true
});

if (result.error) {
  console.error(result.error);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
