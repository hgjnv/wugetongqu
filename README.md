# 格物童趣 · GitHub Pages + Cloudflare 通用账号版

最终结构：

```text
GitHub Pages
  页面、脚本、图片
        ↓ HTTPS
Cloudflare Pages Functions
  登录、账号、头像、进度、论坛
        ↓
Cloudflare D1
  公共账号数据库
```

GitHub Pages 负责静态页面，Cloudflare Pages Functions + D1 负责通用账号。不需要购买域名，Cloudflare 会提供免费的稳定地址：

```text
https://kids-science-lab-api-legacy.pages.dev
```

## 部署共享账号后端

先安装依赖：

```powershell
npm install
```

登录 Cloudflare：

```powershell
npm run worker:login
```

浏览器会打开 Cloudflare 授权页面。授权完成后运行：

```powershell
npm run worker:setup
```

该命令会自动：

1. 创建 `kids-science-lab` D1 数据库；
2. 把数据库 ID 写入 `worker/wrangler.toml`；
3. 创建用户、会话、帖子、回复和点赞表；
4. 部署 Pages Functions 后端；
5. 把 `pages.dev` 接口地址写入 `public/assets/config.js`。

部署完成后，终端会显示类似：

```text
https://kids-science-lab-api-legacy.pages.dev
```

## 部署 GitHub Pages

静态页面通过自动生成的 `gh-pages` 分支发布。修改 `public` 文件夹后运行：

```powershell
npm run publish:pages
```

脚本会生成只包含站点文件的 `gh-pages` 分支，并把 GitHub Pages 配置为从该分支根目录构建。

在 GitHub 后台也可以检查：

1. 打开 **Settings → Pages**。
2. **Source** 选择 **Deploy from a branch**。
3. **Branch** 选择 `gh-pages`，目录选择 `/ (root)`。
4. 访问 `https://用户名.github.io/仓库名/`。

当前站点：

```text
https://hgjnv.github.io/wugetongqu/
```

页面会从 `public/assets/config.js` 读取共享账号接口地址。也可以用仓库变量覆盖：

**Settings → Secrets and variables → Actions → Variables → New repository variable**

```text
名称：KSL_API_BASE
值：https://kids-science-lab-api-legacy.pages.dev
```

如果设置了 `KSL_API_BASE`，部署时会自动覆盖 `config.js`；没有设置时使用仓库中已提交的地址。

## 通用账号效果

部署完成后：

- 在任何设备打开 GitHub Pages 地址；
- 注册同一个昵称，或者登录已有账号；
- 星星、实验进度、徽章、观察记录、头像和论坛内容会从 Cloudflare D1 读取；
- 论坛帖子、回复和点赞对所有访问者共享；
- 不改 GitHub Pages 页面也能持续同步数据。

游客仍可先体验，进度保存在当前浏览器；登录后，游客进度会带入一个还没有学习记录的账号。

## 星币装扮

“我的成长”页面包含装扮商店。完成实验、答题和任务获得的星星可用于兑换头像光环、花环、星际头盔、闪电和皇冠等装扮。

已购买装扮和当前佩戴装扮会随学习进度同步；购买记录不可重复扣除，重置学习进度时会保留已经购买的装扮。

## 科学宠物

“我的成长”页面还包含科学宠物中心：

- 首只宠物“糯米团”免费领养；
- 其他 7 种宠物使用星星领养；
- 可以切换当前陪伴宠物；
- 喂食消耗 2 星，玩耍消耗 3 星，可提升状态和经验；
- 宠物等级、收藏和当前陪伴宠物会随账号同步；
- 重置学习进度不会删除已经领养的宠物。

## 安全和数据位置

- 密码使用随机盐和 PBKDF2-SHA256 哈希，不保存明文；
- 登录令牌在数据库中只保存 SHA-256 哈希；
- 浏览器通过 `X-KSL-Token` 访问接口；
- GitHub 仓库不会包含 Cloudflare 登录凭证；
- 通用账号数据存放在 Cloudflare D1，不再存放在电脑的 `data` 文件夹。

默认 CORS 配置允许任何来源调用共享账号接口：

```toml
[vars]
ALLOWED_ORIGINS = "*"
```

拿到最终的 GitHub Pages 地址后，可以把这里改成：

```toml
[vars]
ALLOWED_ORIGINS = "https://你的用户名.github.io"
```

然后重新运行：

```powershell
npm run worker:deploy
```

## 本机服务模式

仍可双击 **启动科学乐园.cmd**，或运行：

```powershell
npm start
```

通过 `http://127.0.0.1:3000` 使用。此模式不使用 Cloudflare，数据保存在：

```text
D:\kids-science-lab\data\
```

如果你把 `config.js` 中的 `apiBase` 留空，本机 3000 端口会自动使用 Node 服务；GitHub Pages 会回退到浏览器本地模式。要让 GitHub Pages 使用通用账号，必须保留 `pages.dev` 接口地址。

## 课程视频

课程使用哔哩哔哩官方播放器。页面打开时不会加载视频，只有用户点击“播放视频”后才连接 B 站；也可以点击“去B站看”打开原视频页面。

播放器和原视频地址依赖哔哩哔哩服务，访问者需要能够连接相应视频服务。

## 验证

```powershell
npm test
npm run test:browser
```

`npm test` 验证 Node 本机服务、GitHub Pages 浏览器回退和静态接口；`npm run test:browser` 使用本机 Edge/Chrome 验证本机、GitHub Pages 和公共账号模式。

共享账号 API 已通过本地 D1 和公网健康检查，包括注册、登录、头像、跨设备进度、帖子、回复和点赞。项目使用 `pages.dev`，因为当前网络会错误解析 `workers.dev`。
