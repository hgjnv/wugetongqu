/* ============================================================
   格物童趣 · 学习论坛
   加载顺序：orig-data → integration → forum → enhance → i18n
   ============================================================ */
(function(){
'use strict';

/* ---------- 1. 接进导航 ---------- */
NAV.push({id:'forum',name:'学习论坛',icon:'users'});
NAV_SHORT.forum='论坛';

/* ---------- 2. 状态 ---------- */
let POSTS=[];
let forumCat='全部';
let forumLoading=false;
let curPost=null;

function ftrans(s){return window.t?window.t(s):s}
function fesc(s){return typeof esc==='function'?esc(s):String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function ftime(ts){
  const d=new Date(ts||Date.now());
  const diff=Date.now()-(ts||Date.now());
  if(diff<60*1000)return ftrans('刚刚');
  if(diff<60*60*1000)return Math.floor(diff/60000)+ftrans(' 分钟前');
  if(diff<24*60*60*1000)return Math.floor(diff/3600000)+ftrans(' 小时前');
  if(diff<7*24*60*60*1000)return Math.floor(diff/86400000)+ftrans(' 天前');
  return (d.getMonth()+1)+'/'+d.getDate();
}
function favatar(p,cls){
  const bg=p.color||'#F2D160';
  const source=p.avatar&&window.kslMediaURL?window.kslMediaURL(p.avatar):p.avatar;
  const ver=source&&p.avatarAt&&!String(source).startsWith('data:')?'?v='+p.avatarAt:'';
  const av=source?'<img src="'+fesc(source)+ver+'" alt="">':fesc((p.name||'?').slice(0,1));
  return '<span class="f-av '+(cls||'')+'" style="background:'+bg+'">'+av+'</span>';
}

/* ---------- 3. 路由包裹 ---------- */
const _goForum=go;
go=function(page){
  if(page==='forum'){
    currentPage=page;S.lastPage=page;save();renderNav();
    const _sh=document.getElementById('moreSheet');if(_sh)_sh.classList.remove('open');
    viewForum(document.getElementById('app'));
    window.scrollTo({top:0,behavior:'instant'});
    return;
  }
  _goForum(page);
};

/* ---------- 4. 数据加载 ---------- */
async function loadPosts(){
  try{
    const j=await api('/api/posts');
    POSTS=(j.posts||[]);
    if(window.__markMyPosts)window.__markMyPosts(POSTS);
  }catch(e){
    POSTS=[];
  }
}

/* ---------- 5. 列表页 ---------- */
async function viewForum(app){
  if(!app)return;
  const forumSub=window.KSL_REMOTE_MODE
    ?'把你的实验发现，讲给大家一起听'
    :window.KSL_STATIC_MODE?'把实验发现保存在当前浏览器里，独自整理或和家人共用':'把你的实验发现，讲给大家一起听';
  app.innerHTML='<div class="page"><div class="sec-head"><div class="sec-title"><div class="sec-ico" style="background:#C5B5E0">'+ic('users')+'</div><div><h2>'+ftrans('学习论坛')+'</h2><p>'+ftrans(forumSub)+'</p></div></div>'
    +'<button class="btn btn-primary" onclick="openCompose()">'+ic('plus')+' '+ftrans('我来分享')+'</button></div>'
    +'<div class="forum-hero">'+ic('sparkle')+'<div><b>'+ftrans('晒出你的小发现')+'</b><span>'+ftrans('一次成功的实验、一个奇怪的现象、一个好点子——都值得被看见')+'</span></div></div>'
    +'<div class="filter-chips" id="forumCats"></div>'
    +'<div id="forumList"><div class="forum-loading">'+ftrans('正在加载大家的分享…')+'</div></div></div>';
  renderForumCats();
  await loadPosts();
  renderForumList();
}
function renderForumCats(){
  const host=document.getElementById('forumCats');if(!host)return;
  const cats=['全部','心得','提问','发现'];
  host.innerHTML=cats.map(c=>'<button class="chip '+(forumCat===c?'active':'')+'" onclick="setForumCat(\''+c+'\')">'+ftrans(c)+'</button>').join('');
}
function setForumCat(c){forumCat=c;renderForumCats();renderForumList()}
function renderForumList(){
  const host=document.getElementById('forumList');if(!host)return;
  const list=POSTS.filter(p=>forumCat==='全部'||p.cat===forumCat);
  if(!list.length){
    host.innerHTML='<div class="empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><h3>'+ftrans('还没有人分享')+'</h3><p>'+ftrans('来做第一个分享学习心得的人吧')+'</p><button class="btn btn-primary" onclick="openCompose()">'+ftrans('我来分享')+'</button></div>';
    return;
  }
  host.innerHTML='<div class="forum-list">'+list.map(p=>{
    const liked=p.liked||window.__iLiked&&window.__iLiked(p);
    return '<article class="forum-card" onclick="openPost(\''+p.id+'\')">'
      +'<div class="f-top">'+favatar(p)+'<div class="f-meta"><b>'+fesc(p.name)+'</b><span>'+ftime(p.created)+'</span></div><span class="f-cat cat-'+fesc(p.cat)+'">'+ftrans(p.cat)+'</span></div>'
      +'<h3>'+fesc(p.title)+'</h3>'
      +'<p class="f-body">'+fesc(p.body)+'</p>'
      +'<div class="f-foot"><span class="f-like'+(liked?' on':'')+'">'+ic('heart')+' '+p.likes+'</span>'
      +'<span>'+ic('users')+' '+p.replies+'</span><span class="f-read">'+ftrans('查看详情')+' '+ic('arrow')+'</span></div></article>';
  }).join('')+'</div>';
}

/* ---------- 6. 发帖弹窗 ---------- */
window.openCompose=function(){
  if(!USER){toast(ftrans('先登录账号，才能分享哦'),true);if(window.showAuth)window.showAuth('login');return}
  modal(ftrans('分享学习心得'),
    '<div class="compose">'+
    '<div class="field"><label>'+ftrans('标题')+'</label><input id="cpTitle" maxlength="40" placeholder="'+ftrans('给你的分享起个标题')+'"></div>'+
    '<div class="field"><label>'+ftrans('分类')+'</label><div class="cp-cats" id="cpCats">'+
      ['心得','提问','发现'].map((c,i)=>'<button class="chip '+(i===0?'active':'')+'" data-c="'+c+'" onclick="pickForumCat(this)">'+ftrans(c)+'</button>').join('')+
    '</div></div>'+
    '<div class="field"><label>'+ftrans('内容')+'</label><textarea id="cpBody" maxlength="600" rows="6" placeholder="'+ftrans('实验成功了吗？遇到了什么有趣的现象？写下你的发现和想法…')+'"></textarea><span class="cp-count" id="cpCount">0 / 600</span></div>'+
    '<button class="btn btn-primary cp-submit" onclick="submitPost()">'+ftrans('发布分享')+' '+ic('arrow')+'</button>'+
    '</div>');
  const ta=document.getElementById('cpBody');
  if(ta)ta.oninput=function(){const n=document.getElementById('cpCount');if(n)n.textContent=ta.value.length+' / 600'};
  setTimeout(()=>{const t=document.getElementById('cpTitle');if(t)t.focus()},80);
};
window.pickForumCat=function(btn){
  document.querySelectorAll('#cpCats .chip').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
};
window.submitPost=async function(){
  if(forumLoading)return;
  const title=(document.getElementById('cpTitle')||{}).value||'';
  const body=(document.getElementById('cpBody')||{}).value||'';
  let cat='心得';
  const on=document.querySelector('#cpCats .chip.active');if(on)cat=on.getAttribute('data-c');
  if(title.trim().length<2){toast(ftrans('标题至少写 2 个字'),true);return}
  if(body.trim().length<2){toast(ftrans('内容至少写 2 个字'),true);return}
  forumLoading=true;
  try{
    await api('/api/post',{method:'POST',body:JSON.stringify({title:title.trim(),body:body.trim(),cat:cat})});
    closeModal();forumLoading=false;
    toast(ftrans('发布成功！'),true);
    go('forum');
  }catch(e){
    forumLoading=false;
    toast(window.t?window.t(e.message):e.message,true);
  }
};

/* ---------- 7. 详情弹窗 ---------- */
window.openPost=async function(id){
  modal(ftrans('分享详情'),'<div class="forum-loading">'+ftrans('正在加载…')+'</div>');
  try{
    const j=await api('/api/post/'+id);
    curPost=j.post;
    renderPostDetail();
  }catch(e){
    document.querySelector('#overlay-root .modal-body').innerHTML='<div class="empty"><p>'+ftrans('这条分享打不开了')+'</p></div>';
  }
};
function renderPostDetail(){
  const p=curPost;if(!p)return;
  const liked=USER&&(p.likes||[]).indexOf(USER.id)>=0;
  const replies=(p.replies||[]).map(r=>
    '<div class="f-reply">'+favatar(r,'small')+'<div class="fr-main"><div class="fr-meta"><b>'+fesc(r.name)+'</b><span>'+ftime(r.created)+'</span></div><p>'+fesc(r.body)+'</p></div></div>').join('');
  const body=
    '<div class="post-detail" data-i18n-skip>'+
    '<div class="pd-top">'+favatar(p)+'<div class="f-meta"><b>'+fesc(p.name)+'</b><span>'+ftime(p.created)+'</span></div><span class="f-cat cat-'+fesc(p.cat)+'">'+ftrans(p.cat)+'</span></div>'+
    '<h2 class="pd-title">'+fesc(p.title)+'</h2>'+
    '<div class="pd-body">'+fesc(p.body)+'</div>'+
    '<div class="pd-actions"><button class="f-like'+(liked?' on':'')+'" onclick="toggleLike(\''+p.id+'\')">'+ic('heart')+' '+ftrans('点赞')+' '+(p.likes||[]).length+'</button>'
      +'<span>'+ic('users')+' '+(p.replies||[]).length+' '+ftrans('条回复')+'</span></div>'+
    '<div class="pd-replies"><div class="pd-rh">'+ftrans('大家的回复')+'</div>'+
      (replies||'<div class="pd-no-reply">'+ftrans('还没有人回复，来说说你的想法')+'</div>')+
    '</div>'+
    '<div class="pd-compose">'+
      (USER?'<textarea id="rpBody" maxlength="400" rows="2" placeholder="'+ftrans('写下你的回复…')+'"></textarea><button class="btn btn-primary" onclick="submitReply(\''+p.id+'\')">'+ftrans('回复')+'</button>'
           :'<div class="pd-login">'+ftrans('登录后可以点赞和回复')+' <button class="set-link" onclick="closeModal();window.showAuth(\'login\')">'+ftrans('去登录')+'</button></div>')+
    '</div></div>';
  document.querySelector('#overlay-root .modal-body').innerHTML=body;
}
window.toggleLike=async function(id){
  if(!USER){toast(ftrans('先登录，才能点赞哦'),true);return}
  try{
    const j=await api('/api/post/'+id+'/like',{method:'POST',body:'{}'});
    if(!curPost)return;
    const me=USER.id;
    curPost.likes=j.liked?(curPost.likes||[]).concat([me]):(curPost.likes||[]).filter(x=>x!==me);
    const i=POSTS.findIndex(p=>p.id===id);
    if(i>=0)POSTS[i].likes=j.likes;
    renderPostDetail();
    renderForumList();
  }catch(e){toast(window.t?window.t(e.message):e.message,true)}
};
window.submitReply=async function(id){
  const ta=document.getElementById('rpBody');if(!ta)return;
  const text=ta.value.trim();
  if(text.length<2){toast(ftrans('回复至少写 2 个字'),true);return}
  try{
    await api('/api/post/'+id+'/reply',{method:'POST',body:JSON.stringify({body:text})});
    const j=await api('/api/post/'+id);
    curPost=j.post;
    const i=POSTS.findIndex(p=>p.id===id);
    if(i>=0)POSTS[i].replies=curPost.replies.length;
    renderPostDetail();renderForumList();
    toast(ftrans('回复成功'),true);
  }catch(e){toast(window.t?window.t(e.message):e.message,true)}
};

/* ---------- 8. 暴露钩子 ---------- */
window.viewForum=viewForum;
window.loadForumPosts=loadPosts;
window.__forumState=()=>POSTS;

/* 切语言后重绘论坛 */
window.onForumLangChanged=function(){
  if(currentPage==='forum'){
    const keepCat=forumCat;
    viewForum(document.getElementById('app')).then(()=>{forumCat=keepCat;renderForumCats();renderForumList()});
  }
  if(document.querySelector('.post-detail'))renderPostDetail();
};

renderNav();
})();
