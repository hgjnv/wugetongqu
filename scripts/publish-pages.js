const { spawnSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function runGit(args, options = {}) {
  const result = spawnSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    stdio: options.capture ? 'pipe' : 'inherit'
  });
  if (result.status !== 0) {
    throw new Error(String(result.stderr || result.stdout || `git ${args.join(' ')} failed`).trim());
  }
  return result.stdout || '';
}

function parseRepository(remote) {
  const match = /github\.com[/:]([^/]+)\/([^/.]+)(?:\.git)?$/i.exec(remote.trim());
  if (!match) throw new Error('origin 不是 GitHub 仓库地址');
  return { owner: match[1], repo: match[2] };
}

function githubToken() {
  const result = spawnSync('git', ['credential', 'fill'], {
    cwd: ROOT,
    input: 'protocol=https\nhost=github.com\n\n',
    encoding: 'utf8',
    windowsHide: true
  });
  if (result.status !== 0) throw new Error('无法读取 GitHub 登录凭证');
  const password = result.stdout.split(/\r?\n/).find((line) => line.startsWith('password='));
  if (!password) throw new Error('GitHub 凭证中没有访问令牌');
  return password.slice('password='.length);
}

async function configurePages(owner, repo) {
  const token = githubToken();
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'kids-science-lab-publisher',
    'Content-Type': 'application/json'
  };
  const body = JSON.stringify({
    build_type: 'legacy',
    source: { branch: 'gh-pages', path: '/' }
  });

  let response = await fetch(`https://api.github.com/repos/${owner}/${repo}/pages`, { headers });
  if (response.status === 404) {
    response = await fetch(`https://api.github.com/repos/${owner}/${repo}/pages`, {
      method: 'POST', headers, body
    });
  } else if (response.ok) {
    response = await fetch(`https://api.github.com/repos/${owner}/${repo}/pages`, {
      method: 'PUT', headers, body
    });
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(`GitHub Pages 配置失败：${response.status} ${data.message || ''}`.trim());
  }
  return fetch(`https://api.github.com/repos/${owner}/${repo}/pages`, { headers }).then((item) => item.json());
}

async function main() {
  const remote = runGit(['remote', 'get-url', 'origin'], { capture: true });
  const { owner, repo } = parseRepository(remote);

  const split = runGit(['subtree', 'split', '--prefix=public', 'HEAD'], { capture: true }).trim();
  if (!/^[0-9a-f]{40}$/.test(split)) throw new Error('无法生成 GitHub Pages 静态内容');
  runGit(['push', 'origin', `${split}:refs/heads/gh-pages`, '--force']);

  const pages = await configurePages(owner, repo);
  console.log(`GitHub Pages 已发布：${pages.html_url}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
