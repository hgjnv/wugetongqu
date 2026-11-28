const assert = require('node:assert/strict');

const base = process.env.WORKER_TEST_URL || 'http://127.0.0.1:8787';

async function request(pathname, options = {}) {
  const response = await fetch(base + pathname, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://example.github.io',
      ...(options.headers || {})
    }
  });
  const type = response.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await response.json() : null;
  return { response, data };
}

async function main() {
  const preflight = await request('/api/register', { method: 'OPTIONS' });
  assert.equal(preflight.response.status, 204);
  assert.equal(preflight.response.headers.get('access-control-allow-origin'), '*');

  const name = '云账号' + Date.now().toString().slice(-6);
  const avatar = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAqf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/Aaf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/Aaf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Aqf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IV//2gAMAwEAAgADAAAAEP/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8QH//EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8QH//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8QH//Z';

  const registered = await request('/api/register', {
    method: 'POST',
    body: JSON.stringify({
      name,
      pass: 'science123',
      color: '#8BB4F7',
      avatar
    })
  });
  assert.equal(registered.response.status, 201, JSON.stringify(registered.data));
  assert.equal(registered.data.user.name, name);
  assert.match(registered.data.user.avatar, /^\/api\/avatar\/u[0-9a-f]{12}$/);
  const token = registered.data.token;

  const me = await request('/api/me', {
    headers: { 'X-KSL-Token': token }
  });
  assert.equal(me.response.status, 200);
  assert.equal(me.data.user.name, name);

  const avatarResponse = await request(registered.data.user.avatar);
  assert.equal(avatarResponse.response.status, 200);
  assert.match(avatarResponse.response.headers.get('content-type'), /^image\/jpeg/);

  const progress = {
    done: ['rainbow'],
    favs: [],
    notes: { rainbow: '云端进度测试' },
    stars: 15,
    quizCorrect: 1,
    quizDone: [],
    noteCount: 1,
    tasksDone: [],
    readArticles: [],
    gamesDone: {},
    learned: [],
    lastPage: 'me',
    theme: 'fresh'
  };
  const saved = await request('/api/progress', {
    method: 'PUT',
    headers: { 'X-KSL-Token': token },
    body: JSON.stringify({ progress })
  });
  assert.equal(saved.response.status, 200);

  const post = await request('/api/post', {
    method: 'POST',
    headers: { 'X-KSL-Token': token },
    body: JSON.stringify({
      title: '公共论坛测试',
      body: '不同设备登录后应该看到同一条帖子。',
      cat: '发现'
    })
  });
  assert.equal(post.response.status, 201, JSON.stringify(post.data));

  const reply = await request('/api/post/' + post.data.id + '/reply', {
    method: 'POST',
    headers: { 'X-KSL-Token': token },
    body: JSON.stringify({ body: '公共回复测试。' })
  });
  assert.equal(reply.response.status, 201, JSON.stringify(reply.data));

  const like = await request('/api/post/' + post.data.id + '/like', {
    method: 'POST',
    headers: { 'X-KSL-Token': token },
    body: '{}'
  });
  assert.equal(like.response.status, 200);
  assert.equal(like.data.liked, true);

  const detail = await request('/api/post/' + post.data.id);
  assert.equal(detail.response.status, 200);
  assert.equal(detail.data.post.replies.length, 1);
  assert.equal(detail.data.post.likes.length, 1);

  await request('/api/logout', {
    method: 'POST',
    headers: { 'X-KSL-Token': token },
    body: '{}'
  });
  const expired = await request('/api/me', {
    headers: { 'X-KSL-Token': token }
  });
  assert.equal(expired.response.status, 401);

  const login = await request('/api/login', {
    method: 'POST',
    body: JSON.stringify({ name, pass: 'science123' })
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.data.user.progress.stars, 15);

  console.log('worker API tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
