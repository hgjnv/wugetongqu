const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
];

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

async function waitForFile(file, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return;
    await delay(100);
  }
  throw new Error('浏览器调试端口没有就绪');
}

async function waitForJson(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch (error) {
      lastError = error;
    }
    await delay(100);
  }
  throw lastError || new Error('浏览器调试接口没有就绪');
}

async function readFileWithRetry(file) {
  const deadline = Date.now() + 5000;
  let lastError;
  while (Date.now() < deadline) {
    try {
      return fs.readFileSync(file, 'utf8');
    } catch (error) {
      lastError = error;
      if (error.code !== 'EBUSY' && error.code !== 'EPERM') throw error;
    }
    await delay(100);
  }
  throw lastError;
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
  throw new Error('本机服务没有启动：' + stderr);
}

function cdpClient(webSocketUrl) {
  const socket = new WebSocket(webSocketUrl);
  let id = 0;
  const pending = new Map();
  const events = [];

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
      return;
    }
    events.push(message);
  });

  return {
    ready: new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    }),
    events,
    send(method, params = {}) {
      const requestId = ++id;
      return new Promise((resolve, reject) => {
        pending.set(requestId, { resolve, reject });
        socket.send(JSON.stringify({ id: requestId, method, params }));
      });
    },
    close() {
      socket.close();
    }
  };
}

function stopProcessTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore'
    });
  } else {
    child.kill();
  }
}

function removeTempDir(dir) {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      return;
    } catch (error) {
      if (attempt === 19) {
        console.warn(`temporary directory cleanup skipped: ${dir}`);
        return;
      }
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
  }
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}

async function main() {
  const browser = EDGE_PATHS.find((item) => fs.existsSync(item));
  if (!browser) {
    console.log('browser smoke test skipped: Edge/Chrome not found');
    return;
  }

  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ksl-browser-data-'));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ksl-browser-profile-'));
  const portFile = path.join(profile, 'DevToolsActivePort');
  const server = await startServer(port, dataDir);
  const child = spawn(browser, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    server.base + '/?mode=server'
  ], { stdio: 'ignore', windowsHide: true });

  let client;
  try {
    await waitForFile(portFile, 15000);
    const [debugPort] = (await readFileWithRetry(portFile)).trim().split(/\r?\n/);
    const targets = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`, 10000);
    const target = targets.find((item) => item.type === 'page' && item.url.startsWith(server.base));
    assert.ok(target, 'local page target not found');

    client = cdpClient(target.webSocketDebuggerUrl);
    await client.ready;
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.enable');
    await client.send('Log.enable');

    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1200,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false
    });
    await delay(800);
    const boot = await evaluate(client, `({
      api: typeof window.api === 'function',
      appReady: !!document.querySelector('#app .page'),
      title: document.title
    })`);
    assert.deepEqual(boot, {
      api: true,
      appReady: true,
      title: '格物童趣 ， 小学科学实验与科普平台'
    });
    const guestAccountChip = await evaluate(client, `(()=>{
      const chip=document.getElementById('userChip');
      return {display:getComputedStyle(chip).display,text:chip.textContent.replace(/\\s+/g,' ').trim()};
    })()`);
    assert.notEqual(guestAccountChip.display, 'none');
    assert.match(guestAccountChip.text, /登录/);

    const fontFamilies = await evaluate(client, `(async()=>{
      await document.fonts.load('400 16px ShanHaiYanHuo');
      return {
      body:getComputedStyle(document.body).fontFamily,
      heading:getComputedStyle(document.querySelector('#app h1, #app h2, #app h3')).fontFamily,
      button:getComputedStyle(document.querySelector('button')).fontFamily,
      headingWeight:getComputedStyle(document.querySelector('#app h1, #app h2, #app h3')).fontWeight,
      heroWeight:getComputedStyle(document.querySelector('.hero h1')).fontWeight,
      loaded:document.fonts.check('400 16px ShanHaiYanHuo')
      };
    })()`);
    assert.match(fontFamilies.body, /ShanHaiYanHuo/);
    assert.match(fontFamilies.heading, /ShanHaiYanHuo/);
    assert.match(fontFamilies.button, /ShanHaiYanHuo/);
    assert.equal(fontFamilies.headingWeight, '400');
    assert.equal(fontFamilies.heroWeight, '400');
    assert.equal(fontFamilies.loaded, true);

    const desktopNav = await evaluate(client, `(()=>{
      const main=document.getElementById('mainnav');
      const mobile=document.getElementById('mobileNav');
      return {
        mainDisplay:getComputedStyle(main).display,
        mobileDisplay:getComputedStyle(mobile).display
      };
    })()`);
    assert.deepEqual(desktopNav, { mainDisplay: 'flex', mobileDisplay: 'none' });

    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1000,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false
    });
    await delay(150);
    const compactDesktopNav = await evaluate(client, `(()=>{
      const main=document.getElementById('mainnav');
      const label=main.querySelector('.navpill span');
      return {
        mainDisplay:getComputedStyle(main).display,
        mobileDisplay:getComputedStyle(document.getElementById('mobileNav')).display,
        labelDisplay:getComputedStyle(label).display,
        pageWidth:document.documentElement.scrollWidth,
        viewportWidth:innerWidth
      };
    })()`);
    assert.equal(compactDesktopNav.mainDisplay, 'flex');
    assert.equal(compactDesktopNav.mobileDisplay, 'none');
    assert.equal(compactDesktopNav.labelDisplay, 'none');
    assert.ok(
      compactDesktopNav.pageWidth <= compactDesktopNav.viewportWidth + 1,
      JSON.stringify(compactDesktopNav)
    );

    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 800,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false
    });
    await delay(150);
    const mobileNav = await evaluate(client, `(()=>{
      const nav=document.getElementById('mobileNav');
      const rect=nav.getBoundingClientRect();
      return {
        display:getComputedStyle(nav).display,
        position:getComputedStyle(nav).position,
        mainDisplay:getComputedStyle(document.getElementById('mainnav')).display,
        bottom:Math.round(innerHeight-rect.bottom),
        height:Math.round(rect.height)
      };
    })()`);
    assert.equal(mobileNav.display, 'flex');
    assert.equal(mobileNav.position, 'fixed');
    assert.equal(mobileNav.mainDisplay, 'none');
    assert.ok(mobileNav.bottom >= 0 && mobileNav.bottom <= 2, JSON.stringify(mobileNav));
    assert.ok(mobileNav.height > 40, JSON.stringify(mobileNav));

    const authErrorLayout = await evaluate(client, `(()=>{
      showAuth('login');
      authErr('测试错误提示');
      const box=document.getElementById('authErr');
      const icon=box.querySelector('svg');
      const result={
        errorHeight:Math.round(box.getBoundingClientRect().height),
        iconWidth:Math.round(icon.getBoundingClientRect().width),
        iconHeight:Math.round(icon.getBoundingClientRect().height),
        text:box.querySelector('span').textContent
      };
      closeModal();
      return result;
    })()`);
    assert.ok(authErrorLayout.errorHeight <= 60, JSON.stringify(authErrorLayout));
    assert.ok(authErrorLayout.iconWidth >= 16 && authErrorLayout.iconWidth <= 20, JSON.stringify(authErrorLayout));
    assert.ok(authErrorLayout.iconHeight >= 16 && authErrorLayout.iconHeight <= 20, JSON.stringify(authErrorLayout));
    assert.equal(authErrorLayout.text, '测试错误提示');

    await evaluate(client, `(async()=>{
      showAuth('signup');
      document.getElementById('aName').value='本机测试';
      document.getElementById('aPass').value='science123';
      document.getElementById('aPass2').value='science123';
      await doSignup();
      await new Promise(resolve=>setTimeout(resolve,80));
    })()`);

    const account = await evaluate(client, `(async()=>{
      addStars(3);
      await syncNow();
      const me=await api('/api/me');
      return {
        name:USER.name,
        stars:me.user.progress.stars,
        token:!!localStorage.getItem('kq_token_v1')
      };
    })()`);
    assert.deepEqual(account, { name: '本机测试', stars: 3, token: true });
    const signedAccountChip = await evaluate(client, `(()=>{
      const chip=document.getElementById('userChip');
      return {
        display:getComputedStyle(chip).display,
        name:chip.querySelector('.uc-txt b')?.textContent||'',
        avatar:!!chip.querySelector('.uc-av')
      };
    })()`);
    assert.notEqual(signedAccountChip.display, 'none');
    assert.equal(signedAccountChip.name, '本机测试');
    assert.equal(signedAccountChip.avatar, true);

    const outfit = await evaluate(client, `(async()=>{
      window.confirm=()=>true;
      S.stars=100;
      save();
      chooseOutfit('star');
      await syncNow();
      const me=await api('/api/me');
      return {
        stars:S.stars,
        active:S.activeOutfit,
        owned:S.ownedOutfits.includes('star'),
        synced:me.user.progress.activeOutfit,
        cards:document.querySelectorAll('.outfit-card').length,
        avatar:!!document.querySelector('#userChip .outfit-star')
      };
    })()`);
    assert.deepEqual(outfit, {
      stars: 80,
      active: 'star',
      owned: true,
      synced: 'star',
      cards: 17,
      avatar: true
    });

    const pet = await evaluate(client, `(async()=>{
      selectPet('mochi');
      await new Promise(resolve=>setTimeout(resolve,100));
      document.getElementById('petCenter').scrollIntoView({block:'start'});
      await new Promise(resolve=>setTimeout(resolve,100));
      const scrollBefore=scrollY;
      feedPet();
      await new Promise(resolve=>setTimeout(resolve,150));
      const scrollAfter=scrollY;
      playWithPet();
      await syncNow();
      const me=await api('/api/me');
      return {
        stars:S.stars,
        active:S.petActive,
        synced:me.user.progress.petActive,
        exp:S.petData.mochi.exp,
        level:petLevel(S.petData.mochi.exp),
        cards:document.querySelectorAll('.pet-card').length,
        visible:!document.getElementById('petCompanion').hidden,
        scrollBefore,
        scrollAfter
      };
    })()`);
    assert.deepEqual(pet, {
      stars: 75,
      active: 'mochi',
      synced: 'mochi',
      exp: 18,
      level: 1,
      cards: 8,
      visible: true,
      scrollBefore: pet.scrollBefore,
      scrollAfter: pet.scrollAfter
    });
    assert.ok(pet.scrollBefore > 50, JSON.stringify(pet));
    assert.ok(Math.abs(pet.scrollAfter - pet.scrollBefore) <= 2, JSON.stringify(pet));

    const machine = await evaluate(client, `(async()=>{
      const stage=document.createElement('div');
      const controls=document.createElement('div');
      document.body.appendChild(stage);
      document.body.appendChild(controls);
      simSimpleMachine(stage,controls);
      maReset();
      await new Promise(resolve=>setTimeout(resolve,450));
      const moving=document.getElementById('maRise').textContent;
      await new Promise(resolve=>setTimeout(resolve,1250));
      const result={
        moving,
        reset:moving!=='0 cm',
        rise:document.getElementById('maRise').textContent,
        step:document.getElementById('maStep').textContent,
        nextDisabled:document.getElementById('maBtn').disabled
      };
      __cleanupSim();
      stage.remove();controls.remove();
      return result;
    })()`);
    assert.equal(machine.reset, true);
    assert.equal(machine.rise, '0 cm');
    assert.match(machine.step, /第 1 步/);
    assert.equal(machine.nextDisabled, false);

    await evaluate(client, `(async()=>{
      openCompose();
      document.getElementById('cpTitle').value='本机论坛测试';
      document.getElementById('cpBody').value='这些内容由本机 Node 服务保存。';
      await submitPost();
      go('forum');
      await new Promise(resolve=>setTimeout(resolve,250));
    })()`);
    const forum = await evaluate(client, `({
      cards: document.querySelectorAll('.forum-card').length,
      heading: document.querySelector('.forum-card h3')?.textContent || ''
    })`);
    assert.deepEqual(forum, { cards: 1, heading: '本机论坛测试' });

    const video = await evaluate(client, `(()=>{
      const host=document.createElement('div');
      host.id='frame-browser-smoke';
      host.innerHTML='<img class="vid-cover" src="assets/videos/u01_air.jpg">';
      document.body.appendChild(host);
      playVideo('browser-smoke','BV1i8411F7XV');
      const result={
        iframe:!!host.querySelector('iframe'),
        source:host.querySelector('iframe')?.getAttribute('src')||''
      };
      host.remove();
      return result;
    })()`);
    assert.deepEqual(video, {
      iframe: true,
      source: 'https://player.bilibili.com/player.html?bvid=BV1i8411F7XV&page=1&high_quality=1&danmaku=0&autoplay=1'
    });

    const serverPostsBeforeStatic = await fetch(server.base + '/api/posts').then((response) => response.json());
    assert.equal(serverPostsBeforeStatic.posts.length, 1);

    client.events.length = 0;
    await client.send('Page.navigate', { url: server.base + '/?mode=static' });
    await delay(1000);
    const staticBoot = await evaluate(client, `({
      staticMode: window.KSL_STATIC_MODE,
      staticStore: !!window.KSLStatic,
      appReady: !!document.querySelector('#app .page')
    })`);
    assert.deepEqual(staticBoot, { staticMode: true, staticStore: true, appReady: true });

    await evaluate(client, `(async()=>{
      showAuth('signup');
      document.getElementById('aName').value='页面测试';
      document.getElementById('aPass').value='science123';
      document.getElementById('aPass2').value='science123';
      await doSignup();
      await new Promise(resolve=>setTimeout(resolve,80));
      addStars(2);
      await syncNow();
      openCompose();
      document.getElementById('cpTitle').value='页面论坛测试';
      document.getElementById('cpBody').value='这条内容只保存在浏览器中。';
      await submitPost();
      go('forum');
      await new Promise(resolve=>setTimeout(resolve,250));
    })()`);
    const staticState = await evaluate(client, `({
      heading:document.querySelector('.forum-card h3')?.textContent||'',
      users:window.KSLStatic.stats().users,
      posts:window.KSLStatic.stats().posts,
      backup:window.KSLStatic.exportBackup().runtime
    })`);
    assert.deepEqual(staticState, {
      heading: '页面论坛测试',
      users: 1,
      posts: 1,
      backup: 'github-pages'
    });

    const serverPostsAfterStatic = await fetch(server.base + '/api/posts').then((response) => response.json());
    assert.equal(serverPostsAfterStatic.posts.length, 1);
    assert.equal(serverPostsAfterStatic.posts[0].title, '本机论坛测试');

    const staticApiRequests = client.events
      .filter((event) => event.method === 'Network.requestWillBeSent')
      .map((event) => event.params.request.url)
      .filter((url) => url.startsWith(server.base + '/api/'));
    assert.deepEqual(staticApiRequests, []);

    const staticExternalRequests = client.events
      .filter((event) => event.method === 'Network.requestWillBeSent')
      .map((event) => event.params.request.url)
      .filter((url) => /^https?:/i.test(url) && !url.startsWith(server.base));
    assert.deepEqual(staticExternalRequests, []);

    client.events.length = 0;
    await client.send('Page.navigate', { url: server.base + '/?mode=remote' });
    await delay(1200);
    const remoteBoot = await evaluate(client, `({
      remoteMode:window.KSL_REMOTE_MODE,
      apiBase:window.KSL_CONFIG?.apiBase||'',
      appReady:!!document.querySelector('#app .page')
    })`);
    assert.equal(remoteBoot.remoteMode, true);
    assert.equal(remoteBoot.apiBase, 'https://kids-science-lab-api-legacy.pages.dev');
    assert.equal(remoteBoot.appReady, true);

    const remoteHealth = await evaluate(client, `api('/api/health')`);
    assert.equal(remoteHealth.ok, true);
    assert.equal(remoteHealth.storage, 'cloudflare-d1');

    const remoteApiRequests = client.events
      .filter((event) => event.method === 'Network.requestWillBeSent')
      .map((event) => event.params.request.url)
      .filter((url) => url.startsWith(remoteBoot.apiBase + '/api/'));
    assert.ok(remoteApiRequests.some((url) => url.endsWith('/api/health')));

    const unexpectedRemoteRequests = client.events
      .filter((event) => event.method === 'Network.requestWillBeSent')
      .map((event) => event.params.request.url)
      .filter((url) => /^https?:/i.test(url)
        && !url.startsWith(server.base)
        && !url.startsWith(remoteBoot.apiBase));
    assert.deepEqual(unexpectedRemoteRequests, []);

    const exceptions = client.events
      .filter((event) => event.method === 'Runtime.exceptionThrown')
      .map((event) => event.params.exceptionDetails.text);
    assert.deepEqual(exceptions, []);

    assert.ok(fs.existsSync(path.join(dataDir, 'users.json')));
    assert.ok(fs.existsSync(path.join(dataDir, 'posts.json')));
    console.log('browser smoke test passed');
  } finally {
    if (client) client.close();
    stopProcessTree(child);
    stopProcessTree(server.child);
    await delay(600);
    removeTempDir(profile);
    removeTempDir(dataDir);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
