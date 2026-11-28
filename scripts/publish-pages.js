const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');

function runGit(args) {
  const result = spawnSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true
  });
  if (result.status !== 0) throw new Error(String(result.stderr || result.stdout).trim());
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

function blobSha(buffer) {
  return crypto.createHash('sha1')
    .update(`blob ${buffer.length}\0`)
    .update(buffer)
    .digest('hex');
}

function publicFiles(directory = PUBLIC, relative = '') {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const rel = path.posix.join(relative, entry.name);
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...publicFiles(full, rel));
    else if (entry.isFile()) {
      const content = fs.readFileSync(full);
      files.push({ path: rel, content, sha: blobSha(content) });
    }
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

function headers(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'kids-science-lab-publisher',
    'Content-Type': 'application/json'
  };
}

async function api(url, token, options = {}) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { ...options, headers: headers(token) });
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }
  throw lastError;
}

async function jsonOrError(response, action) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${action}失败：${response.status} ${data.message || ''}`.trim());
  return data;
}

async function publishBranch(owner, repo, token) {
  const files = publicFiles();
  const refUrl = `https://api.github.com/repos/${owner}/${repo}/git/refs/heads/gh-pages`;
  const refResponse = await api(refUrl, token);
  let currentSha = '';
  let remoteBlobs = new Set();

  if (refResponse.ok) {
    const ref = await jsonOrError(refResponse, '读取 gh-pages 分支');
    currentSha = ref.object.sha;
    const commit = await jsonOrError(
      await api(`https://api.github.com/repos/${owner}/${repo}/git/commits/${currentSha}`, token),
      '读取 gh-pages 提交'
    );
    const tree = await jsonOrError(
      await api(`https://api.github.com/repos/${owner}/${repo}/git/trees/${commit.tree.sha}?recursive=1`, token),
      '读取 gh-pages 文件树'
    );
    remoteBlobs = new Set(tree.tree.filter((item) => item.type === 'blob').map((item) => item.sha));
  } else if (refResponse.status !== 404) {
    await jsonOrError(refResponse, '读取 gh-pages 分支');
  }

  for (const file of files) {
    if (remoteBlobs.has(file.sha)) continue;
    await jsonOrError(
      await api(`https://api.github.com/repos/${owner}/${repo}/git/blobs`, token, {
        method: 'POST',
        body: JSON.stringify({ content: file.content.toString('base64'), encoding: 'base64' })
      }),
      `上传 ${file.path}`
    );
  }

  const tree = await jsonOrError(
    await api(`https://api.github.com/repos/${owner}/${repo}/git/trees`, token, {
      method: 'POST',
      body: JSON.stringify({
        tree: files.map((file) => ({
          path: file.path,
          mode: '100644',
          type: 'blob',
          sha: file.sha
        }))
      })
    }),
    '创建页面文件树'
  );
  const commit = await jsonOrError(
    await api(`https://api.github.com/repos/${owner}/${repo}/git/commits`, token, {
      method: 'POST',
      body: JSON.stringify({
        message: 'Publish static site',
        tree: tree.sha,
        parents: currentSha ? [currentSha] : []
      })
    }),
    '创建页面提交'
  );

  if (currentSha) {
    await jsonOrError(
      await api(refUrl, token, {
        method: 'PATCH',
        body: JSON.stringify({ sha: commit.sha, force: true })
      }),
      '更新 gh-pages 分支'
    );
  } else {
    await jsonOrError(
      await api(`https://api.github.com/repos/${owner}/${repo}/git/refs`, token, {
        method: 'POST',
        body: JSON.stringify({ ref: 'refs/heads/gh-pages', sha: commit.sha })
      }),
      '创建 gh-pages 分支'
    );
  }
}

async function configurePages(owner, repo, token) {
  const url = `https://api.github.com/repos/${owner}/${repo}/pages`;
  const body = JSON.stringify({
    build_type: 'legacy',
    source: { branch: 'gh-pages', path: '/' }
  });
  let response = await api(url, token);
  if (response.status === 404) {
    response = await api(url, token, { method: 'POST', body });
  } else if (response.ok) {
    response = await api(url, token, { method: 'PUT', body });
  }
  if (!response.ok) await jsonOrError(response, '配置 GitHub Pages');
  return jsonOrError(await api(url, token), '读取 GitHub Pages');
}

async function triggerBuild(owner, repo, token) {
  const response = await api(`https://api.github.com/repos/${owner}/${repo}/pages/builds`, token, {
    method: 'POST',
    body: '{}'
  });
  if (!response.ok && response.status !== 409) {
    await jsonOrError(response, '触发 GitHub Pages 构建');
  }
}

async function main() {
  const remote = runGit(['remote', 'get-url', 'origin']);
  const { owner, repo } = parseRepository(remote);
  const token = githubToken();
  await publishBranch(owner, repo, token);
  const pages = await configurePages(owner, repo, token);
  await triggerBuild(owner, repo, token);
  console.log(`GitHub Pages 已发布：${pages.html_url}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
