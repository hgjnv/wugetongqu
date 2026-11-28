const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function startServer(port, dataDir) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: String(port),
      KSL_HOST: '127.0.0.1',
      DATA_DIR: dataDir
    }
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });

  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(base + '/api/health');
      if (response.ok) return { child, base, stderr: () => stderr };
    } catch (error) {}
    await delay(100);
  }
  child.kill();
  throw new Error('server did not start: ' + stderr);
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  child.kill();
  for (let i = 0; i < 30 && child.exitCode === null; i++) await delay(100);
  if (child.exitCode === null) child.kill('SIGKILL');
}

async function json(base, pathname, options = {}) {
  const response = await fetch(base + pathname, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const data = await response.json();
  return { response, data };
}

async function main() {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ksl-server-test-'));
  let server;

  try {
    server = await startServer(port, dataDir);
    const avatar = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAqf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/Aaf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/Aaf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Aqf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IV//2gAMAwEAAgADAAAAEP/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8QH//EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8QH//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8QH//Z';

    const registered = await json(server.base, '/api/register', {
      method: 'POST',
      body: JSON.stringify({
        name: '服务测试',
        pass: 'science123',
        color: '#A8E6CF',
        avatar
      })
    });
    assert.equal(registered.response.status, 201);
    assert.equal(registered.data.user.name, '服务测试');
    assert.match(registered.data.user.avatar, /^\/api\/avatar\/u[0-9a-f]{12}$/);

    const token = registered.data.token;
    const avatarResponse = await fetch(server.base + registered.data.user.avatar);
    assert.equal(avatarResponse.status, 200);
    assert.match(avatarResponse.headers.get('content-type'), /^image\/jpeg/);

    const progress = {
      done: ['rainbow-milk'],
      favs: [],
      notes: {},
      stars: 9,
      quizCorrect: 0,
      quizDone: [],
      noteCount: 0,
      tasksDone: [],
      readArticles: [],
      gamesDone: {},
      learned: [],
      lastPage: 'lab',
      theme: 'fresh'
    };
    const saved = await json(server.base, '/api/progress', {
      method: 'PUT',
      headers: { 'X-KSL-Token': token },
      body: JSON.stringify({ progress })
    });
    assert.equal(saved.response.status, 200);

    const post = await json(server.base, '/api/post', {
      method: 'POST',
      headers: { 'X-KSL-Token': token },
      body: JSON.stringify({
        title: '本机服务论坛',
        body: '帖子保存在项目 data 文件夹。',
        cat: '发现'
      })
    });
    assert.equal(post.response.status, 201);

    const reply = await json(server.base, '/api/post/' + post.data.id + '/reply', {
      method: 'POST',
      headers: { 'X-KSL-Token': token },
      body: JSON.stringify({ body: '回复也只走本机服务。' })
    });
    assert.equal(reply.response.status, 201);

    const like = await json(server.base, '/api/post/' + post.data.id + '/like', {
      method: 'POST',
      headers: { 'X-KSL-Token': token },
      body: '{}'
    });
    assert.equal(like.data.liked, true);

    const page = await fetch(server.base + '/');
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /assets\/integration\.js/);

    const integration = await fetch(server.base + '/assets/integration.js');
    const integrationText = await integration.text();
    assert.match(integrationText, /assets\/videos\/\$\{pic\}\.mp4/);
    assert.doesNotMatch(integrationText, /bilibili|iframe src="https?:/i);

    const loggedOut = await json(server.base, '/api/logout', {
      method: 'POST',
      headers: { 'X-KSL-Token': token },
      body: '{}'
    });
    assert.equal(loggedOut.response.status, 200);

    await stopServer(server.child);
    server = await startServer(port, dataDir);

    const health = await json(server.base, '/api/health');
    assert.deepEqual(health.data, { ok: true, users: 1 });

    const login = await json(server.base, '/api/login', {
      method: 'POST',
      body: JSON.stringify({ name: '服务测试', pass: 'science123' })
    });
    assert.equal(login.response.status, 200);
    assert.equal(login.data.user.progress.stars, 9);

    const posts = await json(server.base, '/api/posts');
    assert.equal(posts.data.posts.length, 1);
    assert.equal(posts.data.posts[0].title, '本机服务论坛');
    assert.equal(posts.data.posts[0].replies, 1);
    assert.equal(posts.data.posts[0].likes, 1);

    assert.ok(fs.existsSync(path.join(dataDir, 'users.json')));
    assert.ok(fs.existsSync(path.join(dataDir, 'posts.json')));
    assert.ok(fs.existsSync(path.join(dataDir, 'sessions.json')));

    console.log('server API tests passed');
  } finally {
    if (server) await stopServer(server.child);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
