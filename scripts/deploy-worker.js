const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const WRANGLER = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const CONFIG = path.join(ROOT, 'worker', 'wrangler.toml');
const PAGES_CONFIG = path.join(ROOT, 'cloudflare-pages', 'wrangler.toml');
const SCHEMA = path.join(ROOT, 'worker', 'schema.sql');
const CLIENT_CONFIG = path.join(ROOT, 'public', 'assets', 'config.js');
const ENV = {
  ...process.env,
  XDG_CONFIG_HOME: path.join(ROOT, '.wrangler-config')
};

fs.mkdirSync(ENV.XDG_CONFIG_HOME, { recursive: true });

function run(args, options = {}) {
  const result = spawnSync(process.execPath, [WRANGLER, ...args], {
    cwd: ROOT,
    env: ENV,
    encoding: 'utf8',
    windowsHide: true,
    stdio: options.capture ? 'pipe' : 'inherit'
  });
  if (options.capture && result.stdout) process.stdout.write(result.stdout);
  if (options.capture && result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0 && !options.allowFailure) {
    const detail = options.capture ? String(result.stderr || result.stdout || '').trim() : '';
    throw new Error(detail || `Wrangler command failed: ${args.join(' ')}`);
  }
  return result;
}

function jsonFromOutput(output) {
  const start = output.indexOf('[');
  const end = output.lastIndexOf(']');
  if (start < 0 || end < start) throw new Error('无法读取 D1 数据库列表');
  return JSON.parse(output.slice(start, end + 1));
}

function main() {
  const whoami = run(['whoami'], { capture: true });
  const identity = `${whoami.stdout}\n${whoami.stderr}`;
  if (/not authenticated/i.test(identity)) {
    throw new Error('请先运行 npm run worker:login 并在浏览器完成 Cloudflare 登录');
  }

  const listed = run(['d1', 'list', '--json'], { capture: true });
  const databases = jsonFromOutput(listed.stdout);
  let database = databases.find((item) => item.name === 'kids-science-lab');

  if (!database) {
    run([
      'd1', 'create', 'kids-science-lab',
      '--location', 'apac',
      '--binding', 'DB',
      '--update-config',
      '--config', CONFIG
    ]);
    const refreshed = run(['d1', 'list', '--json'], { capture: true });
    database = jsonFromOutput(refreshed.stdout).find((item) => item.name === 'kids-science-lab');
  }

  if (!database) throw new Error('D1 数据库创建后仍无法找到');
  const databaseId = database.uuid || database.id;
  if (!databaseId) throw new Error('无法读取 D1 数据库 ID');

  const config = fs.readFileSync(CONFIG, 'utf8');
  fs.writeFileSync(
    CONFIG,
    config.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${databaseId}"`)
  );
  const pagesConfig = fs.readFileSync(PAGES_CONFIG, 'utf8');
  fs.writeFileSync(
    PAGES_CONFIG,
    pagesConfig.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${databaseId}"`)
  );

  run([
    'd1', 'execute', 'kids-science-lab',
    '--remote',
    '--file', SCHEMA,
    '--config', CONFIG
  ]);

  run([
    'pages', 'project', 'create', 'kids-science-lab-api-legacy',
    '--production-branch', 'main',
    '--compatibility-date', '2026-11-28',
    '--cwd', path.dirname(PAGES_CONFIG),
    '--force'
  ], { allowFailure: true });
  run([
    'pages', 'deploy', '.',
    '--cwd', path.dirname(PAGES_CONFIG),
    '--project-name', 'kids-science-lab-api-legacy',
    '--branch', 'main',
    '--commit-dirty=true',
    '--force'
  ]);

  const apiBase = 'https://kids-science-lab-api-legacy.pages.dev';
  fs.writeFileSync(
    CLIENT_CONFIG,
    `window.KSL_CONFIG = ${JSON.stringify({ apiBase }, null, 2)};\n`
  );
  console.log('');
  console.log('共享账号后端部署完成：');
  console.log(apiBase);
  console.log('GitHub Pages 前端配置已写入 public/assets/config.js。');
  console.log('提交并推送这个文件后，GitHub Pages 会连接通用账号服务。');
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
