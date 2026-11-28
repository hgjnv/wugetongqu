/* 奇趣科学乐园 —— 电脑本机服务 + 账号接口，零依赖
   数据默认落在项目 data/ 下：users.json、sessions.json、posts.json、avatars/ */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.KSL_HOST || '127.0.0.1';
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const LEGACY_DATA = path.join(os.homedir(), '.kids-science-lab');
const USERS_FILE = path.join(DATA, 'users.json');
const SESS_FILE = path.join(DATA, 'sessions.json');
const AVATAR_DIR = path.join(DATA, 'avatars');
const POSTS_FILE = path.join(DATA, 'posts.json');

/* 旧版本曾把数据放在用户主目录；首次启动时自动迁到项目 data/。 */
try {
  const hasNew = fs.existsSync(USERS_FILE) || fs.existsSync(POSTS_FILE) || fs.existsSync(AVATAR_DIR);
  if (!hasNew && DATA !== LEGACY_DATA && fs.existsSync(LEGACY_DATA)) {
    fs.cpSync(LEGACY_DATA, DATA, { recursive: true, force: false });
    console.log(`migrated legacy data from ${LEGACY_DATA} to ${DATA}`);
  }
} catch (e) {
  console.warn(`legacy data migration skipped: ${e.message}`);
}

fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(AVATAR_DIR, { recursive: true });

function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}
function writeJSON(file, obj) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, file);
}

/* 每次请求都从磁盘读，不缓存：多进程/重启后状态都一致 */
function loadUsers() {
  const list = readJSON(USERS_FILE, []);
  return Array.isArray(list) ? list : [];
}
function loadSessions() {
  const obj = readJSON(SESS_FILE, {});
  return obj && typeof obj === 'object' ? obj : {};
}
function loadPosts() {
  const list = readJSON(POSTS_FILE, []);
  return Array.isArray(list) ? list : [];
}
function writePosts(list) {
  writeJSON(POSTS_FILE, list.slice(0, 300));
}

/* ---------- 密码 ---------- */
function hashPass(pass, salt) {
  return crypto.scryptSync(String(pass), salt, 64).toString('hex');
}
function checkPass(pass, user) {
  const h = hashPass(pass, user.salt);
  const a = Buffer.from(h, 'hex');
  const b = Buffer.from(user.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
/* 同一来源连续输错就缓一缓，挡一下瞎猜密码 */
const fails = new Map();
function noteFail(key) {
  const v = fails.get(key) || { n: 0, t: Date.now() };
  if (Date.now() - v.t > 10 * 60 * 1000) { v.n = 0; v.t = Date.now(); }
  v.n += 1;
  fails.set(key, v);
}
function isBlocked(key) {
  const v = fails.get(key);
  return !!v && Date.now() - v.t < 10 * 60 * 1000 && v.n >= 8;
}
function newToken() {
  return crypto.randomBytes(24).toString('hex');
}

/* ---------- 响应工具 ---------- */
function sendJSON(res, code, obj) {
  const buf = Buffer.from(JSON.stringify(obj));
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    'Cache-Control': 'no-store'
  });
  res.end(buf);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 400 * 1024) { reject(new Error('内容太大')); req.destroy(); return; }
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('数据格式不对')); }
    });
    req.on('error', reject);
  });
}
function pubUser(u) {
  return {
    id: u.id, name: u.name, color: u.color || '#F2D160',
    avatar: u.avatar || '', avatarAt: u.avatarAt || 0,
    created: u.created, progress: u.progress || null
  };
}
/* ---------- 头像：浏览器端先裁成正方形 JPEG，这里只做校验和落盘 ---------- */
function avatarPath(uid) {
  return path.join(AVATAR_DIR, uid + '.jpg');
}
function saveAvatar(uid, data) {
  const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(data || ''));
  if (!m) return null;
  const buf = Buffer.from(m[1].replace(/\s/g, ''), 'base64');
  /* 画布导出的就是 JPEG，认一下文件头，别把乱七八糟的东西写进去 */
  if (buf.length < 20 || buf.length > 1024 * 1024 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  fs.writeFileSync(avatarPath(uid), buf);
  return Date.now();
}
function removeAvatar(uid) {
  try { fs.unlinkSync(avatarPath(uid)); } catch (e) {}
}

/* 平台网关会占用 Authorization 头，自己的登录凭证走自定义头 */
function tokenOf(req) {
  const own = req.headers['x-ksl-token'];
  if (own) return String(own).trim();
  return '';
}
function currentUser(req) {
  const token = tokenOf(req);
  if (!token) return null;
  const sess = loadSessions()[token];
  if (!sess) return null;
  if (Date.now() - (sess.at || 0) > 60 * 24 * 3600 * 1000) return null;
  return loadUsers().find((u) => u.id === sess.uid) || null;
}
function cleanName(v) {
  return String(v || '').replace(/\s+/g, ' ').trim().slice(0, 12);
}
function nameTaken(name, exceptId) {
  const lower = name.toLowerCase();
  return loadUsers().some((u) => u.id !== exceptId && u.name.toLowerCase() === lower);
}
function issueSession(user) {
  const token = newToken();
  const sessions = loadSessions();
  sessions[token] = { uid: user.id, at: Date.now() };
  const now = Date.now();
  Object.keys(sessions).forEach((t) => {
    if (now - (sessions[t].at || 0) > 60 * 24 * 3600 * 1000) delete sessions[t];
  });
  writeJSON(SESS_FILE, sessions);
  return token;
}

/* ---------- 接口 ---------- */
async function handleApi(req, res, pathname) {
  if (pathname === '/api/register' && req.method === 'POST') {
    const body = await readBody(req);
    const name = cleanName(body.name);
    const pass = String(body.pass || '');
    if (name.length < 2) return sendJSON(res, 400, { error: '昵称至少 2 个字' });
    if (pass.length < 6) return sendJSON(res, 400, { error: '密码至少 6 位' });
    if (pass.length > 64) return sendJSON(res, 400, { error: '密码太长了' });
    if (nameTaken(name)) return sendJSON(res, 409, { error: '这个昵称已经有人用了，换一个' });
    const salt = crypto.randomBytes(16).toString('hex');
    const user = {
      id: 'u' + crypto.randomBytes(6).toString('hex'),
      name,
      salt,
      hash: hashPass(pass, salt),
      color: /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : '#F2D160',
      created: Date.now(),
      progress: null
    };
    const at = saveAvatar(user.id, body.avatar);
    if (at) { user.avatar = '/api/avatar/' + user.id; user.avatarAt = at; }
    const list = loadUsers();
    list.push(user);
    writeJSON(USERS_FILE, list);
    const token = issueSession(user);
    return sendJSON(res, 201, { token, user: pubUser(user) });
  }

  if (pathname === '/api/login' && req.method === 'POST') {
    const body = await readBody(req);
    const name = cleanName(body.name);
    const key = (req.socket.remoteAddress || '') + '|' + name.toLowerCase();
    if (isBlocked(key)) return sendJSON(res, 429, { error: '试错次数太多，等 10 分钟再来' });
    const user = loadUsers().find((u) => u.name.toLowerCase() === name.toLowerCase());
    if (!user) { noteFail(key); return sendJSON(res, 401, { error: '没有这个昵称，检查一下或者去注册' }); }
    if (!checkPass(String(body.pass || ''), user)) { noteFail(key); return sendJSON(res, 401, { error: '密码不对，再试一次' }); }
    fails.delete(key);
    const token = issueSession(user);
    return sendJSON(res, 200, { token, user: pubUser(user) });
  }

  if (pathname === '/api/logout' && req.method === 'POST') {
    const token = tokenOf(req);
    if (token) {
      const sess = loadSessions();
      if (sess[token]) {
        delete sess[token];
        writeJSON(SESS_FILE, sess);
      }
    }
    return sendJSON(res, 200, { ok: true });
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJSON(res, 200, { ok: true, users: loadUsers().length });
  }

  /* 头像图片公开可读，不需要登录凭证 */
  if (pathname.startsWith('/api/avatar/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const uid = pathname.slice('/api/avatar/'.length);
    if (!/^u[0-9a-f]{12}$/.test(uid)) return sendJSON(res, 404, { error: '没有这个头像' });
    const file = avatarPath(uid);
    if (!fs.existsSync(file)) return sendJSON(res, 404, { error: '没有这个头像' });
    const buf = fs.readFileSync(file);
    res.writeHead(200, {
      'Content-Type': 'image/jpeg',
      'Content-Length': buf.length,
      'Cache-Control': 'public, max-age=86400'
    });
    return res.end(req.method === 'HEAD' ? undefined : buf);
  }

  /* 论坛帖子列表：公开可读，游客也能看大家的心得 */
  if (pathname === '/api/posts' && req.method === 'GET') {
    const list = loadPosts().map((p) => ({
      id: p.id, name: p.name, color: p.color, avatar: p.avatar || '', avatarAt: p.avatarAt || 0,
      title: p.title, body: p.body, cat: p.cat || '心得', created: p.created,
      likes: (p.likes || []).length, replies: (p.replies || []).length, liked: false
    }));
    list.sort((a, b) => b.created - a.created);
    return sendJSON(res, 200, { posts: list });
  }
  if (pathname.startsWith('/api/post/') && req.method === 'GET') {
    const id = pathname.slice('/api/post/'.length);
    const p = loadPosts().find((x) => x.id === id);
    if (!p) return sendJSON(res, 404, { error: '这条分享不见了' });
    return sendJSON(res, 200, { post: p });
  }

  const user = currentUser(req);
  if (!user) return sendJSON(res, 401, { error: '还没有登录，或登录已过期' });

  if (pathname === '/api/avatar' && req.method === 'POST') {
    const body = await readBody(req);
    const list = loadUsers();
    const target = list.find((u) => u.id === user.id);
    if (!target) return sendJSON(res, 404, { error: '账号不见了，重新登录试试' });
    if (body.remove) {
      removeAvatar(user.id);
      delete target.avatar;
      delete target.avatarAt;
    } else {
      const at = saveAvatar(user.id, body.data);
      if (!at) return sendJSON(res, 400, { error: '图片没传上去，换一张再试' });
      target.avatar = '/api/avatar/' + user.id;
      target.avatarAt = at;
    }
    writeJSON(USERS_FILE, list);
    return sendJSON(res, 200, { user: pubUser(target) });
  }

  if (pathname === '/api/me' && req.method === 'GET') {
    return sendJSON(res, 200, { user: pubUser(user) });
  }

  if (pathname === '/api/name' && req.method === 'PUT') {
    const body = await readBody(req);
    const name = cleanName(body.name);
    if (name.length < 2) return sendJSON(res, 400, { error: '昵称至少 2 个字' });
    if (nameTaken(name, user.id)) return sendJSON(res, 409, { error: '这个昵称已经有人用了' });
    const list = loadUsers();
    const target = list.find((u) => u.id === user.id);
    if (!target) return sendJSON(res, 404, { error: '账号不见了，重新登录试试' });
    target.name = name;
    writeJSON(USERS_FILE, list);
    return sendJSON(res, 200, { user: pubUser(user) });
  }

  if (pathname === '/api/progress' && req.method === 'PUT') {
    const body = await readBody(req);
    const p = body.progress;
    if (!p || typeof p !== 'object' || Array.isArray(p)) return sendJSON(res, 400, { error: '进度格式不对' });
    const list = loadUsers();
    const target = list.find((u) => u.id === user.id);
    if (!target) return sendJSON(res, 404, { error: '账号不见了，重新登录试试' });
    target.progress = p;
    target.updatedAt = Date.now();
    writeJSON(USERS_FILE, list);
    return sendJSON(res, 200, { ok: true, updatedAt: user.updatedAt });
  }

  /* ---------- 论坛：发帖 / 回复 / 点赞 ---------- */
  if (pathname === '/api/post' && req.method === 'POST') {
    const body = await readBody(req);
    const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const text = String(body.body || '').trim().slice(0, 600);
    const cat = ['心得', '提问', '发现'].indexOf(body.cat) >= 0 ? body.cat : '心得';
    if (title.length < 2) return sendJSON(res, 400, { error: '标题至少写 2 个字' });
    if (text.length < 2) return sendJSON(res, 400, { error: '内容至少写 2 个字' });
    const list = loadPosts();
    const last = list.find((p) => p.uid === user.id && Date.now() - p.created < 10 * 1000);
    if (last) return sendJSON(res, 429, { error: '歇 10 秒再发一条吧' });
    const post = {
      id: 'p' + crypto.randomBytes(6).toString('hex'), uid: user.id,
      name: user.name, color: user.color || '#F2D160', avatar: user.avatar || '', avatarAt: user.avatarAt || 0,
      title, body: text, cat, created: Date.now(), likes: [], replies: []
    };
    list.push(post);
    writePosts(list);
    return sendJSON(res, 201, { ok: true, id: post.id });
  }

  if (pathname.startsWith('/api/post/') && req.method === 'POST') {
    const parts = pathname.slice('/api/post/'.length).split('/');
    const id = parts[0];
    const action = parts[1];
    const list = loadPosts();
    const post = list.find((p) => p.id === id);
    if (!post) return sendJSON(res, 404, { error: '这条分享不见了' });
    const body = await readBody(req);

    if (action === 'like') {
      post.likes = post.likes || [];
      const i = post.likes.indexOf(user.id);
      if (i >= 0) post.likes.splice(i, 1);
      else post.likes.push(user.id);
      writePosts(list);
      return sendJSON(res, 200, { ok: true, liked: i < 0, likes: post.likes.length });
    }

    if (action === 'reply') {
      const text = String(body.body || '').trim().slice(0, 400);
      if (text.length < 2) return sendJSON(res, 400, { error: '回复至少写 2 个字' });
      const last = (post.replies || []).find((r) => r.uid === user.id && Date.now() - r.created < 5 * 1000);
      if (last) return sendJSON(res, 429, { error: '慢一点，歇 5 秒再回复' });
      post.replies = post.replies || [];
      post.replies.push({
        id: 'r' + crypto.randomBytes(5).toString('hex'), uid: user.id,
        name: user.name, color: user.color || '#F2D160', avatar: user.avatar || '', avatarAt: user.avatarAt || 0,
        body: text, created: Date.now()
      });
      writePosts(list);
      return sendJSON(res, 201, { ok: true, count: post.replies.length });
    }
  }

  return sendJSON(res, 404, { error: '没有这个接口' });
}

/* ---------- 静态文件 ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8'
};

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const filePath = path.join(PUB, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(PUB)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('禁止访问');
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      /* 单页应用：找不到就回首页 */
      const fallback = path.join(PUB, 'index.html');
      return fs.readFile(fallback, (e2, buf) => {
        if (e2) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('页面不存在');
        }
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
        res.end(buf);
      });
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const cache = ext === '.html' ? 'no-cache' : 'public, max-age=604800';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': cache,
      'Last-Modified': stat.mtime.toUTCString()
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

/* ---------- 启动 ---------- */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const pathname = url.pathname;
  if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname).catch((e) => {
      sendJSON(res, 400, { error: e.message || '请求处理失败' });
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('只支持 GET');
  }
  serveStatic(req, res, pathname);
});

server.listen(PORT, HOST, () => {
  const shownHost = HOST === '0.0.0.0' ? '127.0.0.1' : HOST;
  console.log(`kids-science-lab ready: http://${shownHost}:${PORT}`);
  console.log(`data=${DATA}, users=${loadUsers().length}, pid=${process.pid}`);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用。可以设置 PORT 环境变量换一个端口。`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});
