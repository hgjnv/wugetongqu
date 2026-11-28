/* ============================================================
   GitHub Pages 静态模式数据层
   仅在不能运行 Node 服务的静态站点中使用，按浏览器分别保存数据。
   ============================================================ */
(function () {
  'use strict';

  const STORE_KEY = 'kq_pages_store_v1';
  const SESSION_AGE = 60 * 24 * 60 * 60 * 1000;
  const MAX_POSTS = 150;
  const KDF_ITERATIONS = 120000;
  const encoder = new TextEncoder();
  const loginFails = new Map();

  function emptyStore() {
    return { version: 1, users: [], sessions: {}, posts: [] };
  }

  function validStore(data) {
    return data && typeof data === 'object'
      && Array.isArray(data.users)
      && data.sessions && typeof data.sessions === 'object'
      && Array.isArray(data.posts);
  }

  function loadStore() {
    try {
      const data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (validStore(data)) return data;
    } catch (e) {}
    return emptyStore();
  }

  function saveStore(data) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (e) {
      throw new Error('浏览器存储空间不足，请先导出备份或换一张更小的头像');
    }
  }

  function cleanName(value) {
    return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 12);
  }

  function nameTaken(store, name, exceptId) {
    const lower = name.toLowerCase();
    return store.users.some((user) => user.id !== exceptId && user.name.toLowerCase() === lower);
  }

  function randomHex(bytes) {
    const values = new Uint8Array(bytes);
    crypto.getRandomValues(values);
    return Array.from(values, (value) => value.toString(16).padStart(2, '0')).join('');
  }

  function fallbackHash(password, salt) {
    let a = 2166136261;
    let b = 2246822519;
    const text = salt + ':' + password;
    for (let round = 0; round < 20000; round++) {
      for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i) + round;
        a ^= code;
        a = Math.imul(a, 16777619);
        b ^= code + a;
        b = Math.imul(b, 3266489917);
      }
    }
    return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
  }

  async function hashPassword(password, salt) {
    const subtle = globalThis.crypto && globalThis.crypto.subtle;
    if (!subtle) return fallbackHash(password, salt);
    try {
      const key = await subtle.importKey(
        'raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']
      );
      const bits = await subtle.deriveBits({
        name: 'PBKDF2',
        salt: encoder.encode(salt),
        iterations: KDF_ITERATIONS,
        hash: 'SHA-256'
      }, key, 256);
      return Array.from(new Uint8Array(bits), (value) => value.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      return fallbackHash(password, salt);
    }
  }

  async function checkPassword(password, user) {
    const actual = await hashPassword(password, user.salt);
    const expected = String(user.hash || '');
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) {
      diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
    }
    return diff === 0;
  }

  function cleanAvatar(data) {
    const value = String(data || '');
    const match = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
    if (!match) return '';
    try {
      const bytes = atob(match[1].replace(/\s/g, ''));
      if (bytes.length < 20 || bytes.length > 1024 * 1024) return '';
      return value;
    } catch (e) {
      return '';
    }
  }

  function publicUser(user) {
    return {
      id: user.id,
      name: user.name,
      color: user.color || '#F2D160',
      avatar: user.avatar || '',
      avatarAt: user.avatarAt || 0,
      created: user.created,
      progress: user.progress || null
    };
  }

  function pruneSessions(store) {
    const now = Date.now();
    Object.keys(store.sessions).forEach((token) => {
      if (now - (store.sessions[token].at || 0) > SESSION_AGE) delete store.sessions[token];
    });
  }

  function issueSession(store, user) {
    pruneSessions(store);
    let token = randomHex(24);
    while (store.sessions[token]) token = randomHex(24);
    store.sessions[token] = { uid: user.id, at: Date.now() };
    return token;
  }

  function currentUser(store, token) {
    const session = token ? store.sessions[token] : null;
    if (!session || Date.now() - (session.at || 0) > SESSION_AGE) return null;
    return store.users.find((user) => user.id === session.uid) || null;
  }

  function requireUser(store, token) {
    const user = currentUser(store, token);
    if (!user) throw new Error('还没有登录，或登录已过期');
    return user;
  }

  function parseBody(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try {
      return JSON.parse(String(raw));
    } catch (e) {
      throw new Error('数据格式不对');
    }
  }

  function avatarOf(store, uid) {
    const user = store.users.find((item) => item.id === uid);
    return user ? { avatar: user.avatar || '', avatarAt: user.avatarAt || 0 } : { avatar: '', avatarAt: 0 };
  }

  function publicPost(post, store) {
    const avatar = avatarOf(store, post.uid);
    return {
      id: post.id,
      name: post.name,
      color: post.color,
      avatar: avatar.avatar,
      avatarAt: avatar.avatarAt,
      title: post.title,
      body: post.body,
      cat: post.cat || '心得',
      created: post.created,
      likes: (post.likes || []).length,
      replies: (post.replies || []).length,
      liked: false
    };
  }

  function detailPost(post, store) {
    const avatar = avatarOf(store, post.uid);
    return {
      ...post,
      avatar: avatar.avatar,
      avatarAt: avatar.avatarAt,
      replies: (post.replies || []).map((reply) => ({
        ...reply,
        ...avatarOf(store, reply.uid)
      }))
    };
  }

  function failKey(token, name) {
    return String(token || 'static') + '|' + name.toLowerCase();
  }

  function isBlocked(key) {
    const item = loginFails.get(key);
    if (!item || Date.now() - item.time > 10 * 60 * 1000) return false;
    return item.count >= 8;
  }

  function noteFail(key) {
    const old = loginFails.get(key);
    const fresh = !old || Date.now() - old.time > 10 * 60 * 1000;
    loginFails.set(key, {
      count: fresh ? 1 : old.count + 1,
      time: fresh ? Date.now() : old.time
    });
  }

  async function request(path, method, rawBody, token) {
    method = String(method || 'GET').toUpperCase();
    const body = parseBody(rawBody);
    const pathname = String(path || '').split('?')[0];
    const store = loadStore();

    if (pathname === '/api/register' && method === 'POST') {
      const name = cleanName(body.name);
      const password = String(body.pass || '');
      if (name.length < 2) throw new Error('昵称至少 2 个字');
      if (password.length < 6) throw new Error('密码至少 6 位');
      if (password.length > 64) throw new Error('密码太长了');
      if (nameTaken(store, name)) throw new Error('这个昵称已经有人用了，换一个');

      const salt = randomHex(16);
      const avatar = cleanAvatar(body.avatar);
      const user = {
        id: 'u' + randomHex(6),
        name,
        salt,
        hash: await hashPassword(password, salt),
        color: /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : '#F2D160',
        created: Date.now(),
        progress: null,
        avatar,
        avatarAt: avatar ? Date.now() : 0
      };
      store.users.push(user);
      const newToken = issueSession(store, user);
      saveStore(store);
      return { token: newToken, user: publicUser(user) };
    }

    if (pathname === '/api/login' && method === 'POST') {
      const name = cleanName(body.name);
      const key = failKey(token, name);
      if (isBlocked(key)) throw new Error('试错次数太多，等 10 分钟再来');
      const user = store.users.find((item) => item.name.toLowerCase() === name.toLowerCase());
      if (!user) {
        noteFail(key);
        throw new Error('没有这个昵称，检查一下或者去注册');
      }
      if (!(await checkPassword(String(body.pass || ''), user))) {
        noteFail(key);
        throw new Error('密码不对，再试一次');
      }
      loginFails.delete(key);
      const newToken = issueSession(store, user);
      saveStore(store);
      return { token: newToken, user: publicUser(user) };
    }

    if (pathname === '/api/logout' && method === 'POST') {
      if (token && store.sessions[token]) {
        delete store.sessions[token];
        saveStore(store);
      }
      return { ok: true };
    }

    if (pathname === '/api/health' && method === 'GET') {
      return { ok: true, users: store.users.length, storage: 'browser' };
    }

    if (pathname === '/api/posts' && method === 'GET') {
      const posts = store.posts.map((post) => publicPost(post, store)).sort((a, b) => b.created - a.created);
      return { posts };
    }

    if (pathname.startsWith('/api/post/') && method === 'GET') {
      const id = pathname.slice('/api/post/'.length);
      const post = store.posts.find((item) => item.id === id);
      if (!post) throw new Error('这条分享不见了');
      return { post: detailPost(post, store) };
    }

    const user = requireUser(store, token);

    if (pathname === '/api/avatar' && method === 'POST') {
      if (body.remove) {
        user.avatar = '';
        user.avatarAt = 0;
      } else {
        const avatar = cleanAvatar(body.data);
        if (!avatar) throw new Error('图片没保存好，换一张再试');
        user.avatar = avatar;
        user.avatarAt = Date.now();
      }
      saveStore(store);
      return { user: publicUser(user) };
    }

    if (pathname === '/api/me' && method === 'GET') {
      return { user: publicUser(user) };
    }

    if (pathname === '/api/name' && method === 'PUT') {
      const name = cleanName(body.name);
      if (name.length < 2) throw new Error('昵称至少 2 个字');
      if (nameTaken(store, name, user.id)) throw new Error('这个昵称已经有人用了');
      user.name = name;
      saveStore(store);
      return { user: publicUser(user) };
    }

    if (pathname === '/api/progress' && method === 'PUT') {
      const progress = body.progress;
      if (!progress || typeof progress !== 'object' || Array.isArray(progress)) {
        throw new Error('进度格式不对');
      }
      user.progress = progress;
      user.updatedAt = Date.now();
      saveStore(store);
      return { ok: true, updatedAt: user.updatedAt };
    }

    if (pathname === '/api/post' && method === 'POST') {
      const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      const text = String(body.body || '').trim().slice(0, 600);
      const cat = ['心得', '提问', '发现'].includes(body.cat) ? body.cat : '心得';
      if (title.length < 2) throw new Error('标题至少写 2 个字');
      if (text.length < 2) throw new Error('内容至少写 2 个字');
      const last = store.posts.find((post) => post.uid === user.id && Date.now() - post.created < 10000);
      if (last) throw new Error('歇 10 秒再发一条吧');
      const post = {
        id: 'p' + randomHex(6),
        uid: user.id,
        name: user.name,
        color: user.color || '#F2D160',
        title,
        body: text,
        cat,
        created: Date.now(),
        likes: [],
        replies: []
      };
      store.posts.push(post);
      store.posts = store.posts.slice(-MAX_POSTS);
      saveStore(store);
      return { ok: true, id: post.id };
    }

    if (pathname.startsWith('/api/post/') && method === 'POST') {
      const parts = pathname.slice('/api/post/'.length).split('/');
      const post = store.posts.find((item) => item.id === parts[0]);
      if (!post) throw new Error('这条分享不见了');
      const action = parts[1];

      if (action === 'like') {
        post.likes = post.likes || [];
        const index = post.likes.indexOf(user.id);
        if (index >= 0) post.likes.splice(index, 1);
        else post.likes.push(user.id);
        saveStore(store);
        return { ok: true, liked: index < 0, likes: post.likes.length };
      }

      if (action === 'reply') {
        const text = String(body.body || '').trim().slice(0, 400);
        if (text.length < 2) throw new Error('回复至少写 2 个字');
        post.replies = post.replies || [];
        const last = post.replies.find((reply) => reply.uid === user.id && Date.now() - reply.created < 5000);
        if (last) throw new Error('慢一点，歇 5 秒再回复');
        post.replies.push({
          id: 'r' + randomHex(5),
          uid: user.id,
          name: user.name,
          color: user.color || '#F2D160',
          body: text,
          created: Date.now()
        });
        saveStore(store);
        return { ok: true, count: post.replies.length };
      }
    }

    throw new Error('没有这个接口');
  }

  function exportBackup() {
    return {
      app: 'kids-science-lab',
      version: 1,
      runtime: 'github-pages',
      exportedAt: new Date().toISOString(),
      data: loadStore()
    };
  }

  function importBackup(backup) {
    if (!backup || backup.app !== 'kids-science-lab' || !validStore(backup.data)) {
      throw new Error('这不是有效的格物童趣浏览器备份');
    }
    saveStore(backup.data);
    return { ok: true };
  }

  function stats() {
    const store = loadStore();
    return { users: store.users.length, posts: store.posts.length, storage: 'browser' };
  }

  window.KSLStatic = { request, exportBackup, importBackup, stats };
})();
