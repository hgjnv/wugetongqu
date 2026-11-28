const SESSION_AGE = 60 * 24 * 60 * 60 * 1000;
const KDF_ITERATIONS = 60000;
const encoder = new TextEncoder();

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const configured = String(env.ALLOWED_ORIGINS || '*').split(',').map((item) => item.trim()).filter(Boolean);
  const allowed = configured.includes('*') || configured.includes(origin);
  return {
    'Access-Control-Allow-Origin': configured.includes('*') ? '*' : (allowed ? origin : 'null'),
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-KSL-Token',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function json(request, env, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(request, env),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function fail(request, env, message, status = 400) {
  return json(request, env, { error: message }, status);
}

function randomHex(bytes) {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return Array.from(data, (value) => value.toString(16).padStart(2, '0')).join('');
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), (value) => value.toString(16).padStart(2, '0')).join('');
}

async function sha256(text) {
  return toHex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
}

async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: encoder.encode(salt),
    iterations: KDF_ITERATIONS,
    hash: 'SHA-256'
  }, key, 256);
  return toHex(bits);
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

function cleanName(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 12);
}

function cleanAvatar(value) {
  const data = String(value || '');
  const match = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(data);
  if (!match) return '';
  try {
    const bytes = atob(match[1].replace(/\s/g, ''));
    if (bytes.length < 20 || bytes.length > 1024 * 1024) return '';
    return data;
  } catch (error) {
    return '';
  }
}

function tokenOf(request) {
  return String(request.headers.get('X-KSL-Token') || '').trim();
}

function avatarURL(userId) {
  return '/api/avatar/' + userId;
}

function publicUser(user) {
  let progress = null;
  try {
    progress = user.progress ? JSON.parse(user.progress) : null;
  } catch (error) {}
  return {
    id: user.id,
    name: user.name,
    color: user.color || '#F2D160',
    avatar: user.avatar ? avatarURL(user.id) : '',
    avatarAt: user.avatar_at || 0,
    created: user.created,
    progress
  };
}

async function issueSession(env, userId) {
  const token = randomHex(24);
  const tokenHash = await sha256(token);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, ?, ?, ?)')
      .bind(tokenHash, userId, now, now + SESSION_AGE)
  ]);
  return token;
}

async function currentUser(request, env) {
  const token = tokenOf(request);
  const tokenHash = token ? await sha256(token) : '';
  if (!tokenHash) return null;
  const row = await env.DB.prepare(
    'SELECT u.*, s.expires AS session_expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? LIMIT 1'
  ).bind(tokenHash).first();
  if (!row) return null;
  if (Number(row.session_expires) < Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  return row;
}

async function parseBody(request) {
  if (!request.headers.get('Content-Length') && !request.headers.get('Transfer-Encoding')) return {};
  try {
    return await request.json();
  } catch (error) {
    throw new Error('数据格式不对');
  }
}

async function postsList(request, env) {
  const result = await env.DB.prepare(`
    SELECT p.id, p.title, p.body, p.cat, p.created,
      u.id AS uid, u.name, u.color, u.avatar, u.avatar_at,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS likes_count,
      (SELECT COUNT(*) FROM replies r WHERE r.post_id = p.id) AS replies_count
    FROM posts p
    JOIN users u ON u.id = p.user_id
    ORDER BY p.created DESC
    LIMIT 300
  `).all();
  const posts = result.results.map((post) => ({
    id: post.id,
    name: post.name,
    color: post.color,
    avatar: post.avatar ? avatarURL(post.uid) : '',
    avatarAt: post.avatar_at || 0,
    title: post.title,
    body: post.body,
    cat: post.cat || '心得',
    created: post.created,
    likes: post.likes_count,
    replies: post.replies_count,
    liked: false
  }));
  return json(request, env, { posts });
}

async function postDetail(request, env, id) {
  const post = await env.DB.prepare(`
    SELECT p.*, u.name, u.color, u.avatar, u.avatar_at
    FROM posts p
    JOIN users u ON u.id = p.user_id
    WHERE p.id = ?
    LIMIT 1
  `).bind(id).first();
  if (!post) return fail(request, env, '这条分享不见了', 404);

  const [likes, replies] = await Promise.all([
    env.DB.prepare('SELECT user_id FROM likes WHERE post_id = ? ORDER BY created').bind(id).all(),
    env.DB.prepare(`
      SELECT r.id, r.user_id, r.body, r.created, u.name, u.color, u.avatar, u.avatar_at
      FROM replies r
      JOIN users u ON u.id = r.user_id
      WHERE r.post_id = ?
      ORDER BY r.created
    `).bind(id).all()
  ]);

  return json(request, env, {
    post: {
      id: post.id,
      uid: post.user_id,
      name: post.name,
      color: post.color,
      avatar: post.avatar ? avatarURL(post.user_id) : '',
      avatarAt: post.avatar_at || 0,
      title: post.title,
      body: post.body,
      cat: post.cat || '心得',
      created: post.created,
      likes: likes.results.map((item) => item.user_id),
      replies: replies.results.map((reply) => ({
        id: reply.id,
        uid: reply.user_id,
        name: reply.name,
        color: reply.color,
        avatar: reply.avatar ? avatarURL(reply.user_id) : '',
        avatarAt: reply.avatar_at || 0,
        body: reply.body,
        created: reply.created
      }))
    }
  });
}

async function handleApi(request, env, pathname) {
  if (pathname === '/api/register' && request.method === 'POST') {
    const body = await parseBody(request);
    const name = cleanName(body.name);
    const password = String(body.pass || '');
    if (name.length < 2) return fail(request, env, '昵称至少 2 个字');
    if (password.length < 6) return fail(request, env, '密码至少 6 位');
    if (password.length > 64) return fail(request, env, '密码太长了');
    const existing = await env.DB.prepare('SELECT id FROM users WHERE name = ? COLLATE NOCASE LIMIT 1').bind(name).first();
    if (existing) return fail(request, env, '这个昵称已经有人用了，换一个', 409);

    const salt = randomHex(16);
    const user = {
      id: 'u' + randomHex(6),
      name,
      salt,
      hash: await hashPassword(password, salt),
      color: /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : '#F2D160',
      avatar: cleanAvatar(body.avatar),
      now: Date.now()
    };
    try {
      await env.DB.prepare(
        'INSERT INTO users (id, name, salt, hash, color, avatar, avatar_at, created, progress, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        user.id, user.name, user.salt, user.hash, user.color,
        user.avatar || null, user.avatar ? user.now : null, user.now, null, user.now
      ).run();
    } catch (error) {
      return fail(request, env, '这个昵称已经有人用了，换一个', 409);
    }
    const token = await issueSession(env, user.id);
    return json(request, env, {
      token,
      user: publicUser({
        id: user.id,
        name: user.name,
        color: user.color,
        avatar: user.avatar,
        avatar_at: user.now,
        created: user.now,
        progress: null
      })
    }, 201);
  }

  if (pathname === '/api/login' && request.method === 'POST') {
    const body = await parseBody(request);
    const name = cleanName(body.name);
    const user = await env.DB.prepare('SELECT * FROM users WHERE name = ? COLLATE NOCASE LIMIT 1').bind(name).first();
    if (!user) return fail(request, env, '没有这个昵称，检查一下或者去注册', 401);
    if (!(await checkPassword(String(body.pass || ''), user))) {
      return fail(request, env, '密码不对，再试一次', 401);
    }
    const token = await issueSession(env, user.id);
    return json(request, env, { token, user: publicUser(user) });
  }

  if (pathname === '/api/logout' && request.method === 'POST') {
    const token = tokenOf(request);
    if (token) {
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    }
    return json(request, env, { ok: true });
  }

  if (pathname === '/api/health' && request.method === 'GET') {
    const row = await env.DB.prepare('SELECT COUNT(*) AS users FROM users').first();
    return json(request, env, { ok: true, users: row.users, storage: 'cloudflare-d1' });
  }

  if (pathname === '/api/posts' && request.method === 'GET') {
    return postsList(request, env);
  }

  if (pathname.startsWith('/api/post/') && request.method === 'GET') {
    return postDetail(request, env, pathname.slice('/api/post/'.length));
  }

  if (pathname.startsWith('/api/avatar/') && request.method === 'GET') {
    const userId = pathname.slice('/api/avatar/'.length);
    if (!/^u[0-9a-f]{12}$/.test(userId)) return fail(request, env, '没有这个头像', 404);
    const user = await env.DB.prepare('SELECT avatar FROM users WHERE id = ? LIMIT 1').bind(userId).first();
    const match = user && /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(user.avatar || '');
    if (!match) return fail(request, env, '没有这个头像', 404);
    const bytes = Uint8Array.from(atob(match[2].replace(/\s/g, '')), (character) => character.charCodeAt(0));
    return new Response(bytes, {
      headers: {
        'Content-Type': 'image/' + match[1],
        'Cache-Control': 'public, max-age=86400'
      }
    });
  }

  const user = await currentUser(request, env);
  if (!user) return fail(request, env, '还没有登录，或登录已过期', 401);

  if (pathname === '/api/avatar' && request.method === 'POST') {
    const body = await parseBody(request);
    if (body.remove) {
      await env.DB.prepare('UPDATE users SET avatar = NULL, avatar_at = NULL, updated_at = ? WHERE id = ?')
        .bind(Date.now(), user.id).run();
      user.avatar = null;
      user.avatar_at = null;
    } else {
      const avatar = cleanAvatar(body.data);
      if (!avatar) return fail(request, env, '图片没保存好，换一张再试');
      const now = Date.now();
      await env.DB.prepare('UPDATE users SET avatar = ?, avatar_at = ?, updated_at = ? WHERE id = ?')
        .bind(avatar, now, now, user.id).run();
      user.avatar = avatar;
      user.avatar_at = now;
    }
    return json(request, env, { user: publicUser(user) });
  }

  if (pathname === '/api/me' && request.method === 'GET') {
    return json(request, env, { user: publicUser(user) });
  }

  if (pathname === '/api/name' && request.method === 'PUT') {
    const body = await parseBody(request);
    const name = cleanName(body.name);
    if (name.length < 2) return fail(request, env, '昵称至少 2 个字');
    const taken = await env.DB.prepare('SELECT id FROM users WHERE name = ? COLLATE NOCASE AND id <> ? LIMIT 1').bind(name, user.id).first();
    if (taken) return fail(request, env, '这个昵称已经有人用了', 409);
    try {
      await env.DB.prepare('UPDATE users SET name = ?, updated_at = ? WHERE id = ?').bind(name, Date.now(), user.id).run();
    } catch (error) {
      return fail(request, env, '这个昵称已经有人用了', 409);
    }
    user.name = name;
    return json(request, env, { user: publicUser(user) });
  }

  if (pathname === '/api/progress' && request.method === 'PUT') {
    const body = await parseBody(request);
    const progress = body.progress;
    if (!progress || typeof progress !== 'object' || Array.isArray(progress)) {
      return fail(request, env, '进度格式不对');
    }
    const now = Date.now();
    await env.DB.prepare('UPDATE users SET progress = ?, updated_at = ? WHERE id = ?')
      .bind(JSON.stringify(progress), now, user.id).run();
    return json(request, env, { ok: true, updatedAt: now });
  }

  if (pathname === '/api/post' && request.method === 'POST') {
    const body = await parseBody(request);
    const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const text = String(body.body || '').trim().slice(0, 600);
    const cat = ['心得', '提问', '发现'].includes(body.cat) ? body.cat : '心得';
    if (title.length < 2) return fail(request, env, '标题至少写 2 个字');
    if (text.length < 2) return fail(request, env, '内容至少写 2 个字');
    const now = Date.now();
    const recent = await env.DB.prepare('SELECT id FROM posts WHERE user_id = ? AND created > ? LIMIT 1')
      .bind(user.id, now - 10000).first();
    if (recent) return fail(request, env, '歇 10 秒再发一条吧', 429);
    const id = 'p' + randomHex(6);
    await env.DB.prepare(
      'INSERT INTO posts (id, user_id, title, body, cat, created) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(id, user.id, title, text, cat, now).run();
    return json(request, env, { ok: true, id }, 201);
  }

  if (pathname.startsWith('/api/post/') && request.method === 'POST') {
    const parts = pathname.slice('/api/post/'.length).split('/');
    const postId = parts[0];
    const action = parts[1];
    const post = await env.DB.prepare('SELECT id, user_id FROM posts WHERE id = ? LIMIT 1').bind(postId).first();
    if (!post) return fail(request, env, '这条分享不见了', 404);

    if (action === 'like') {
      const existing = await env.DB.prepare('SELECT 1 AS found FROM likes WHERE post_id = ? AND user_id = ? LIMIT 1')
        .bind(postId, user.id).first();
      if (existing) {
        await env.DB.prepare('DELETE FROM likes WHERE post_id = ? AND user_id = ?').bind(postId, user.id).run();
      } else {
        await env.DB.prepare('INSERT INTO likes (post_id, user_id, created) VALUES (?, ?, ?)')
          .bind(postId, user.id, Date.now()).run();
      }
      const count = await env.DB.prepare('SELECT COUNT(*) AS total FROM likes WHERE post_id = ?').bind(postId).first();
      return json(request, env, { ok: true, liked: !existing, likes: count.total });
    }

    if (action === 'reply') {
      const body = await parseBody(request);
      const text = String(body.body || '').trim().slice(0, 400);
      if (text.length < 2) return fail(request, env, '回复至少写 2 个字');
      const now = Date.now();
      const recent = await env.DB.prepare('SELECT id FROM replies WHERE post_id = ? AND user_id = ? AND created > ? LIMIT 1')
        .bind(postId, user.id, now - 5000).first();
      if (recent) return fail(request, env, '慢一点，歇 5 秒再回复', 429);
      await env.DB.prepare('INSERT INTO replies (id, post_id, user_id, body, created) VALUES (?, ?, ?, ?, ?)')
        .bind('r' + randomHex(5), postId, user.id, text, now).run();
      const count = await env.DB.prepare('SELECT COUNT(*) AS total FROM replies WHERE post_id = ?').bind(postId).first();
      return json(request, env, { ok: true, count: count.total }, 201);
    }
  }

  return fail(request, env, '没有这个接口', 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    if (!env.DB) return fail(request, env, 'D1 数据库没有绑定', 500);
    if (!url.pathname.startsWith('/api/')) return fail(request, env, '接口不存在', 404);
    try {
      return await handleApi(request, env, url.pathname);
    } catch (error) {
      console.error(error);
      return fail(request, env, error.message || '服务处理失败', 500);
    }
  }
};
