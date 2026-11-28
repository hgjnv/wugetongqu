const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class MemoryStorage {
  constructor() {
    this.values = new Map();
  }
  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }
  setItem(key, value) {
    this.values.set(key, String(value));
  }
  removeItem(key) {
    this.values.delete(key);
  }
  clear() {
    this.values.clear();
  }
}

global.window = global;
global.localStorage = new MemoryStorage();
global.crypto = crypto.webcrypto;

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'static-api.js'), 'utf8');
vm.runInThisContext(source, { filename: 'static-api.js' });

async function expectError(fn, pattern) {
  let error = null;
  try {
    await fn();
  } catch (caught) {
    error = caught;
  }
  assert.ok(error, 'expected an error');
  assert.match(error.message, pattern);
}

async function main() {
  const avatar = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAqf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/Aaf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/Aaf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Aqf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IV//2gAMAwEAAgADAAAAEP/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8QH//EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8QH//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8QH//Z';

  const registered = await window.KSLStatic.request('/api/register', 'POST', JSON.stringify({
    name: '页面测试',
    pass: 'science123',
    color: '#F2D160',
    avatar
  }), '');
  assert.equal(registered.user.name, '页面测试');
  assert.equal(registered.user.avatar, avatar);
  const token = registered.token;

  const me = await window.KSLStatic.request('/api/me', 'GET', '', token);
  assert.equal(me.user.id, registered.user.id);

  const progress = { done: ['rainbow'], stars: 7, notes: {}, lastPage: 'games' };
  await window.KSLStatic.request('/api/progress', 'PUT', JSON.stringify({ progress }), token);
  const saved = await window.KSLStatic.request('/api/me', 'GET', '', token);
  assert.deepEqual(saved.user.progress, progress);

  const created = await window.KSLStatic.request('/api/post', 'POST', JSON.stringify({
    title: '页面论坛测试',
    body: '这条内容只保存在浏览器中。',
    cat: '心得'
  }), token);
  assert.match(created.id, /^p[0-9a-f]{12}$/);

  const rawStore = JSON.parse(window.localStorage.getItem('kq_pages_store_v1'));
  assert.equal(rawStore.posts[0].avatar, undefined, 'post should reference the user avatar instead of duplicating it');

  const list = await window.KSLStatic.request('/api/posts', 'GET', '', '');
  assert.equal(list.posts.length, 1);
  assert.equal(list.posts[0].avatar, avatar);

  await window.KSLStatic.request('/api/post/' + created.id + '/reply', 'POST', JSON.stringify({
    body: '浏览器里的回复。'
  }), token);
  const like = await window.KSLStatic.request('/api/post/' + created.id + '/like', 'POST', '{}', token);
  assert.equal(like.liked, true);

  const detail = await window.KSLStatic.request('/api/post/' + created.id, 'GET', '', '');
  assert.equal(detail.post.replies.length, 1);
  assert.equal(detail.post.replies[0].avatar, avatar);

  const backup = window.KSLStatic.exportBackup();
  assert.equal(backup.runtime, 'github-pages');

  await window.KSLStatic.request('/api/logout', 'POST', '{}', token);
  await expectError(
    () => window.KSLStatic.request('/api/me', 'GET', '', token),
    /登录/
  );
  await expectError(
    () => window.KSLStatic.request('/api/login', 'POST', JSON.stringify({
      name: '页面测试',
      pass: 'wrong-password'
    }), ''),
    /密码/
  );

  const login = await window.KSLStatic.request('/api/login', 'POST', JSON.stringify({
    name: '页面测试',
    pass: 'science123'
  }), '');
  assert.equal(login.user.progress.stars, 7);

  window.localStorage.clear();
  window.KSLStatic.importBackup(backup);
  const stats = window.KSLStatic.stats();
  assert.deepEqual(stats, { users: 1, posts: 1, storage: 'browser' });

  const health = await window.KSLStatic.request('/api/health', 'GET', '', '');
  assert.equal(health.storage, 'browser');
  assert.equal(health.users, 1);

  console.log('static API tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
