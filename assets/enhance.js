/* ============================================================
   精细化增强层：字段统一 / 观察记录闭环 / 图标收敛
   加载顺序：orig-data.js → integration.js → enhance.js
   ============================================================ */
(function(){
'use strict';

/* ---------- 0.5 主题系统：完成实验逐级解锁 ---------- */
const THEMES=[
  {id:'fresh',name:'清新蓝绿',need:0,  c1:'#10a8a0',c2:'#0b8d86',c3:'#7fd8cf'},
  {id:'warm', name:'暖阳橙',  need:3,  c1:'#f0930b',c2:'#d97c06',c3:'#ffd58a'},
  {id:'mint', name:'薄荷绿',  need:6,  c1:'#1eb980',c2:'#139c69',c3:'#9ce7c4'},
  {id:'dream',name:'梦幻紫',  need:9,  c1:'#9b5cf0',c2:'#8342d8',c3:'#d6b6ff'},
  {id:'night',name:'星夜蓝',  need:12, c1:'#4f6bed',c2:'#3b56d4',c3:'#a9b8ff'}
];
const OUTFITS=[
  {id:'none',name:'自然装扮',desc:'清清爽爽，保持原样',price:0,mark:'我'},
  {id:'star',name:'星星光环',desc:'闪闪发光的探索者',price:20,mark:'★'},
  {id:'bubble',name:'泡泡光环',desc:'像实验气泡一样轻盈',price:25,mark:'○'},
  {id:'rainbow',name:'彩虹光圈',desc:'把好运戴在头像上',price:35,mark:'◒'},
  {id:'moon',name:'月光守护',desc:'安静的夜空探索者',price:45,mark:'🌙'},
  {id:'flower',name:'春日花环',desc:'带来一整天的好心情',price:50,mark:'✿'},
  {id:'flame',name:'火焰能量',desc:'热情满满的实验精神',price:55,mark:'🔥'},
  {id:'space',name:'星际头盔',desc:'向宇宙出发的小科学家',price:70,mark:'🪐'},
  {id:'rocket',name:'火箭先锋',desc:'点火，向新发现出发',price:80,mark:'🚀'},
  {id:'dino',name:'恐龙伙伴',desc:'和远古朋友一起探索',price:90,mark:'🦖'},
  {id:'lightning',name:'闪电能量',desc:'灵感迸发的实验时刻',price:100,mark:'⚡'},
  {id:'robot',name:'机器人天线',desc:'接收来自未来的好点子',price:110,mark:'🤖'},
  {id:'crown',name:'科学家皇冠',desc:'给最认真探索的你',price:120,mark:'♛'},
  {id:'comet',name:'流星尾迹',desc:'拖着好奇心飞过夜空',price:140,mark:'☄'},
  {id:'microscope',name:'微观探索',desc:'发现看不见的小世界',price:160,mark:'🔬'},
  {id:'planet',name:'行星轨道',desc:'让地球绕着你转一圈',price:180,mark:'🌍'},
  {id:'galaxy',name:'银河领航',desc:'收藏一整片闪亮星河',price:200,mark:'🌌'}
];
const PETS=[
  {id:'mochi',name:'糯米团',kind:'仓鼠助手',emoji:'🐹',price:0,color:'#ffe1a8',desc:'喜欢把实验材料整整齐齐收好'},
  {id:'fox',name:'火火狐',kind:'灵感侦探',emoji:'🦊',price:30,color:'#ffb38c',desc:'总能发现别人忽略的小线索'},
  {id:'penguin',name:'冰冰企鹅',kind:'低温观察员',emoji:'🐧',price:45,color:'#c7e8ff',desc:'陪你研究冰块、水和温度'},
  {id:'panda',name:'竹子熊',kind:'耐心记录员',emoji:'🐼',price:60,color:'#d7efc7',desc:'提醒你每次实验都要认真记录'},
  {id:'dino',name:'豆豆龙',kind:'远古研究员',emoji:'🦖',price:90,color:'#bde7ae',desc:'对化石、火山和地球历史特别好奇'},
  {id:'robot',name:'比特',kind:'计算小助手',emoji:'🤖',price:120,color:'#c9d9e8',desc:'擅长数数、比较和整理观察数据'},
  {id:'rabbit',name:'月月兔',kind:'夜空陪伴员',emoji:'🐰',price:150,color:'#ddd2ff',desc:'喜欢陪你观察月相和星空'},
  {id:'dragon',name:'星火龙',kind:'银河探险家',emoji:'🐉',price:220,color:'#d8c2ff',desc:'传说会守护最勇敢的小科学家'}
];
const PET_COST={feed:2,play:3};
const PET_LEVEL_EXP=40;
function petFind(id){return PETS.find(x=>x.id===id)||null}
function petOwned(id){
  if(id==='mochi')return true;
  return Array.isArray(S.ownedPets)&&S.ownedPets.includes(id);
}
function activePet(){
  const id=S.petActive||'none';
  return id!=='none'&&petOwned(id)?id:'none';
}
function newPetData(){
  return {hunger:80,happiness:80,exp:0,lastCare:Date.now()};
}
function petDataFor(id){
  if(!S.petData||typeof S.petData!=='object')S.petData={};
  if(!S.petData[id])S.petData[id]=newPetData();
  const p=S.petData[id];
  p.hunger=Math.max(0,Math.min(100,Number(p.hunger)||0));
  p.happiness=Math.max(0,Math.min(100,Number(p.happiness)||0));
  p.exp=Math.max(0,Number(p.exp)||0);
  return p;
}
function decayedPet(id){
  const p=petDataFor(id);
  const periods=Math.max(0,Math.floor((Date.now()-(Number(p.lastCare)||Date.now()))/(6*60*60*1000)));
  return {
    ...p,
    hunger:Math.max(0,p.hunger-periods*4),
    happiness:Math.max(0,p.happiness-periods*3)
  };
}
function petLevel(exp){return Math.floor(exp/PET_LEVEL_EXP)+1}
function petMood(p){
  const value=(p.hunger+p.happiness)/2;
  return value>=75?'元气满满':value>=45?'开心陪伴':'想和你玩';
}
function petActionEffect(){
  const host=document.getElementById('petCompanion');
  if(!host)return;
  host.classList.remove('care-bounce');
  void host.offsetWidth;
  host.classList.add('care-bounce');
  setTimeout(()=>host.classList.remove('care-bounce'),700);
}
function selectPet(id){
  const pet=petFind(id);
  if(!pet)return;
  if(petOwned(id)){
    if(activePet()===id){toast('正在陪伴你的是「'+pet.name+'」');return}
    S.petActive=id;
    S.petData=Object.assign({},S.petData,{[id]:decayedPet(id)});
    save();renderPetCompanion();toast('「'+pet.name+'」来陪你探索啦');
    rerenderGrowthPage();
    return;
  }
  if((S.stars||0)<pet.price){
    toast('还差 '+(pet.price-(S.stars||0))+' 颗星星才能领养「'+pet.name+'」');
    return;
  }
  if(!confirm('用 '+pet.price+' 颗星星领养「'+pet.name+'」吗？'))return;
  S.stars-=pet.price;
  S.ownedPets=Array.isArray(S.ownedPets)?S.ownedPets.slice():[];
  if(!S.ownedPets.includes(id))S.ownedPets.push(id);
  if(!S.petData||typeof S.petData!=='object')S.petData={};
  S.petData[id]=newPetData();
  S.petActive=id;
  save();updateStars();renderPetCompanion();confetti();
  toast('领养成功，「'+pet.name+'」会陪你一起做实验');
  rerenderGrowthPage();
}
function careForPet(kind){
  const id=activePet();
  const pet=petFind(id);
  if(!pet){toast('先去领养一只科学宠物吧');openPetCenter();return}
  const cost=PET_COST[kind]||0;
  if((S.stars||0)<cost){toast('还需要 '+cost+' 颗星星才能继续照顾宠物');return}
  const p=decayedPet(id);
  if(kind==='feed'){
    p.hunger=Math.min(100,p.hunger+28);
    p.happiness=Math.min(100,p.happiness+4);
    p.exp+=8;
  }else if(kind==='play'){
    p.happiness=Math.min(100,p.happiness+28);
    p.hunger=Math.max(0,p.hunger-3);
    p.exp+=10;
  }
  p.lastCare=Date.now();
  S.petData[id]=p;
  S.stars-=cost;
  save();updateStars();renderPetCompanion();petActionEffect();
  toast(kind==='feed'?'吃饱啦，经验 +8':'玩得真开心，经验 +10');
  rerenderGrowthPage();
}
function feedPet(){careForPet('feed')}
function playWithPet(){careForPet('play')}
function openPetCenter(){
  if(currentPage!=='me')go('me');
  setTimeout(()=>{
    const el=document.getElementById('petCenter');
    if(el)el.scrollIntoView({behavior:'smooth',block:'start'});
  },80);
}
function renderPetCompanion(){
  const host=document.getElementById('petCompanion');
  if(!host)return;
  const id=activePet();
  const pet=petFind(id);
  if(!pet){host.hidden=true;host.innerHTML='';return}
  const p=decayedPet(id),lv=petLevel(p.exp);
  host.hidden=false;
  host.title='打开科学宠物中心';
  host.innerHTML=`<span class="pet-companion-avatar">${pet.emoji}</span><span class="pet-companion-copy"><b>${pet.name}</b><small>Lv.${lv} · ${petMood(p)}</small></span><span class="pet-companion-arrow">${ic('arrow')}</span>`;
}
function petCenterHTML(){
  const id=activePet(),pet=petFind(id);
  let hero='';
  if(pet){
    const p=decayedPet(id),lv=petLevel(p.exp),inLevel=p.exp%PET_LEVEL_EXP;
    hero=`<div class="pet-hero" style="--pet-color:${pet.color}">
      <div class="pet-portrait"><span>${pet.emoji}</span><i>${petMood(p)}</i></div>
      <div class="pet-current-info"><div class="pet-name-line"><h3>${pet.name}</h3><span>Lv.${lv}</span></div><p>${pet.kind} · ${pet.desc}</p>
        <div class="pet-stat"><span>饱腹</span><i><b style="width:${p.hunger}%"></b></i><em>${p.hunger}</em></div>
        <div class="pet-stat"><span>开心</span><i><b style="width:${p.happiness}%"></b></i><em>${p.happiness}</em></div>
        <div class="pet-level-bar"><span>升级进度</span><i><b style="width:${Math.round(inLevel/PET_LEVEL_EXP*100)}%"></b></i><em>${inLevel}/${PET_LEVEL_EXP}</em></div>
      </div>
      <div class="pet-actions"><button onclick="feedPet()">${ic('sparkle')}<span>喂食<small>${PET_COST.feed}★</small></span></button><button onclick="playWithPet()">${ic('game')}<span>玩耍<small>${PET_COST.play}★</small></span></button></div>
    </div>`;
  }else{
    hero='<div class="pet-empty-first">'+ic('sparkle')+'<div><b>领养第一只科学宠物</b><span>糯米团可以免费领养，陪你一起探索科学。</span></div></div>';
  }
  return `<div class="section pet-center" id="petCenter"><div class="sec-head"><div class="sec-title"><div class="sec-ico" style="background:#ffe4a3">${ic('heart')}</div><div><h2>科学宠物</h2><p>领养伙伴、喂食和玩耍，让它陪你一起成长</p></div></div><span class="shop-balance">${ic('star')} ${S.stars} 星</span></div>
    ${hero}
    <div class="pet-grid">${PETS.map(petItem=>{const owned=petOwned(petItem.id),on=id===petItem.id,short=!owned&&S.stars<petItem.price;return`<button type="button" class="pet-card ${on?'active':''} ${owned?'owned':''} ${short?'short':''}" onclick="selectPet('${petItem.id}')">
      <span class="pet-card-tag">${on?'陪伴中':owned?'已领养':'待领养'}</span>
      <span class="pet-card-emoji" style="background:${petItem.color}">${petItem.emoji}</span>
      <b>${petItem.name}</b><small>${petItem.kind}</small><em>${owned?(on?'正在陪伴':'点击切换'):petItem.price+' ★ 领养'}</em>
    </button>`}).join('')}</div>
    <div class="outfit-tip">${ic('info')} 每只宠物可以独立成长；喂食和玩耍会消耗少量星星，宠物收藏与等级会随账号同步。</div>
  </div>`;
}
function outfitOwned(id){
  return id==='none'||(Array.isArray(S.ownedOutfits)&&S.ownedOutfits.includes(id));
}
function activeOutfit(){
  const id=S.activeOutfit||'none';
  return outfitOwned(id)?id:'none';
}
function chooseOutfit(id){
  const item=OUTFITS.find(x=>x.id===id);
  if(!item)return;
  if(!outfitOwned(id)){
    if((S.stars||0)<item.price){
      toast('还差 '+(item.price-(S.stars||0))+' 颗星星，再去做实验吧');
      return;
    }
    if(!confirm('用 '+item.price+' 颗星星兑换「'+item.name+'」吗？'))return;
    S.stars-=item.price;
    S.ownedOutfits=Array.isArray(S.ownedOutfits)?S.ownedOutfits.slice():[];
    if(!S.ownedOutfits.includes(id))S.ownedOutfits.push(id);
    S.activeOutfit=id;
    save();updateStars();renderNav();confetti();
    toast('兑换成功，已换上「'+item.name+'」');
  }else{
    if(activeOutfit()===id){toast('正在使用「'+item.name+'」');return}
    S.activeOutfit=id;
    save();renderNav();
    toast('已换上「'+item.name+'」');
  }
  rerenderGrowthPage();
}
function outfitPreview(item){
  const avatar=USER&&USER.avatar?`<img src="${esc(kslMediaURL(USER.avatar))}${USER.avatarAt&&!String(kslMediaURL(USER.avatar)).startsWith('data:')?'?v='+USER.avatarAt:''}" alt="">`:item.mark;
  return `<span class="outfit-demo outfit-${item.id}">${avatar}${item.id!=='none'?'<i class="outfit-deco" aria-hidden="true"></i>':''}</span>`;
}
function themeUnlocked(t){return (S.done||[]).length>=t.need}
function applyTheme(){
  let id=S.theme;
  const t=THEMES.find(x=>x.id===id);
  if(!t||!themeUnlocked(t)){id='fresh'}
  document.documentElement.setAttribute('data-theme',id);
}
function themeLevel(){let lv=0;THEMES.forEach(t=>{if(themeUnlocked(t))lv=t.need});return lv}
function setTheme(id){
  const t=THEMES.find(x=>x.id===id);
  if(!t)return;
  if(!themeUnlocked(t)){applyTheme();toast('再完成 '+(t.need-(S.done||[]).length)+' 个实验就能解锁「'+t.name+'」');return}
  S.theme=id;save();applyTheme();toast('已切换到「'+t.name+'」主题');rerenderGrowthPage();
}
// 包装实验完成：检测新解锁主题
const _completeExp=completeExp;
completeExp=function(id){
  const before=themeLevel();
  const r=_completeExp(id);
  if(r){
    const after=themeLevel();
    if(after>before){
      const nt=THEMES.find(x=>x.need===after);
      setTimeout(()=>toast('🎉 解锁新主题「'+(nt?nt.name:'')+'」！去成长页换上吧'),500);
    }
  }
  return r;
};

ARTICLES.forEach(a=>{
  if(!a.cat)a.cat=(a.type||'科学阅读').replace(/页|故事/g,'')||'科学阅读';
  if(!a.type)a.type=a.cat;
  if(!a.desc)a.desc=a.summary||'一篇有趣的小科学故事，读一读，长见识。';
  if(!a.tagColor)a.tagColor='#5b6fc9';
  if(!a.color)a.color='#EFEDE5';
  if(!a.icon)a.icon='book';
  if(typeof a.readMinutes!=='number'||!isFinite(a.readMinutes)){
    const plain=(a.body||'').replace(/<[^>]*>/g,'').replace(/\s/g,'');
    a.readMinutes=Math.max(3,Math.round(plain.length/170));
  }
});

/* ---------- 1. 观察记录：统一为带作者与时间的对象 ---------- */
/* 名字统一来自账号，S.profileName 已在主文件里代理到当前账号 */
function asNote(raw){
  if(raw&&typeof raw==='object')return{text:String(raw.text||''),time:raw.time||'',author:raw.author||S.profileName,exp:raw.exp||''};
  return{text:typeof raw==='string'?raw:'',time:'',author:S.profileName,exp:''};
}
function noteList(){
  return Object.keys(S.notes||{}).map(id=>({id,note:asNote(S.notes[id])})).filter(x=>x.note.text.trim());
}
function refreshNoteCount(){S.noteCount=noteList().length}
refreshNoteCount();
save();

saveNote=function(id){
  const box=document.getElementById('noteArea');
  const v=box?box.value.trim():'';
  if(v){
    const e=EXPS.find(x=>x.id===id);
    S.notes[id]={text:v,time:new Date().toLocaleString('zh-CN',{hour12:false}),author:S.profileName,exp:e?e.name:'科学实验'};
    toast('观察记录已保存 ， '+S.profileName);
  }else{
    delete S.notes[id];
    toast('这条观察记录已清空');
  }
  refreshNoteCount();save();checkBadges(true);
};
function deleteNote(id){
  const n=asNote(S.notes[id]);
  if(!confirm('确定删除「'+(n.exp||'这条记录')+'」的观察记录吗？'))return;
  delete S.notes[id];refreshNoteCount();save();checkBadges(true);
  toast('观察记录已删除');go('me');
}
function setProfileName(){
  if(!USER){toast('先登录账号，才能改昵称');showAuth('signup');return}
  const el=document.getElementById('profileNameInput');
  const v=el?el.value.trim():'';
  if(!v){toast('请填写名字');return}
  if(v.length>12){toast('名字请不超过12个字');return}
  if(v===USER.name){toast('还是原来的名字');return}
  const old=USER.name;
  Object.keys(S.notes||{}).forEach(id=>{const n=asNote(S.notes[id]);if(n.author===old){n.author=v;S.notes[id]=n}});
  save();
  changeName(v).then(()=>{toast('已改名为「'+v+'」');go('me')});
}

/* ---------- 4. 页面渲染小工具 ---------- */
function renderPage(app,html){
  app.innerHTML=`<div class="page">${html}</div>`;
  renderNav();window.scrollTo({top:0,behavior:'instant'});
  renderPetCompanion();
}
function rerenderGrowthPage(){
  const y=window.scrollY;
  viewMe(document.getElementById('app'));
  requestAnimationFrame(()=>window.scrollTo({top:y,behavior:'instant'}));
}

/* ---------- 5. 我的成长：名字、时间、作者、可删除 ---------- */
viewMe=function(app){
  const earned=JSON.parse(localStorage.getItem(KEY+'_badges')||'[]');
  const pct=Math.min(100,Math.round(S.done.length/EXPS.length*100));
  const notes=noteList();
  const savedAt=window.KSL_REMOTE_MODE?'公共账号':window.KSL_STATIC_MODE?'当前浏览器':'这台电脑';
  const guestHint=window.KSL_REMOTE_MODE
    ?'现在是游客身份。<b>登录公共账号</b>后，学习进度可以在不同设备继续。'
    :`现在是游客身份，游客进度也保存在${savedAt}。<b>创建账号</b>后可以区分不同学习档案。`;
  let html=`<div class="profile-hero">${avatarHTML(USER||{color:'#fff'},'avatar','user')}<div class="profile-info"><div style="font-size:13px;opacity:.9;font-weight:700">小小科学家档案</div><h2>${S.profileName}</h2><p>已完成 ${S.done.length} 个实验 ， 获得 ${S.stars} 颗星星 ， 进度 ${pct}%</p><div class="level-bar"><i style="width:${pct}%"></i></div></div></div>
   <div class="panel panel-pad" style="margin-top:18px"><h3>${ic('user')} 我的名字</h3><p style="font-size:12px;font-weight:700;color:var(--ink-soft);margin-bottom:12px">这里就是账号昵称，切换账号时用它，观察记录上也署这个名。改了会保存在${savedAt}。</p>
     <div class="btn-row"><input class="name-input" id="profileNameInput" maxlength="12" value="${S.profileName}" placeholder="写下你的名字"><button class="btn btn-primary" onclick="setProfileName()">${ic('check')} 保存名字</button></div></div>
   <div class="section outfit-shop" id="outfitShop" style="margin-top:22px"><div class="sec-head"><div class="sec-title"><div class="sec-ico" style="background:#F2D160">${ic('sparkle')}</div><div><h2>装扮商店</h2><p>用做实验获得的星星，兑换专属头像装扮</p></div></div><span class="shop-balance">${ic('star')} ${S.stars} 星</span></div>
     <div class="outfit-grid">${OUTFITS.map(o=>{const owned=outfitOwned(o.id),on=activeOutfit()===o.id,short=!owned&&S.stars<o.price;return`<button type="button" class="outfit-card ${on?'active':''} ${owned?'owned':''} ${short?'short':''}" onclick="chooseOutfit('${o.id}')">
       <span class="outfit-card-tag">${on?'使用中':owned?'已拥有':'待兑换'}</span>
       ${outfitPreview(o)}
       <b>${o.name}</b><small>${o.desc}</small>
       <span class="outfit-price">${owned?(on?'正在佩戴':'点击使用'):`${o.price} ★ 兑换`}</span>
     </button>`}).join('')}</div>
     <div class="outfit-tip">${ic('info')} 装扮购买后会永久保留，换设备登录同一账号也能继续使用。</div>
   </div>
   ${petCenterHTML()}
   <div class="section" style="margin-top:22px"><div class="sec-head"><div class="sec-title"><div class="sec-ico" style="background:var(--brand-soft)">${ic('sparkle')}</div><div><h2>主题工坊</h2><p>完成更多实验，解锁新装扮</p></div></div></div>
     <div class="panel panel-pad">
       <div class="theme-grid">${THEMES.map(t=>{const un=themeUnlocked(t),on=(S.theme||'fresh')===t.id;return`<div class="theme-card ${on?'active':''} ${un?'':'locked'}" onclick="setTheme('${t.id}')">
         <span class="theme-tag">${on?'使用中':un?'已解锁':'🔒 未解锁'}</span>
         <div class="theme-dots"><i style="background:${t.c1}"></i><i style="background:${t.c2}"></i><i style="background:${t.c3}"></i></div>
         <b>${t.name}</b><small>${un?(t.need===0?'初始主题':'已解锁'):'完成 '+t.need+' 个实验'}</small>
       </div>`}).join('')}</div>
       <div class="theme-progress"><span>已解锁 ${THEMES.filter(themeUnlocked).length}/${THEMES.length}</span><span class="bar"><i style="width:${Math.round(THEMES.filter(themeUnlocked).length/THEMES.length*100)}%"></i></span><span>${S.done.length} 个实验</span></div>
     </div></div>
   <div class="stat-row" style="margin-top:22px">
     ${statCard('flask','#E8614F',S.done.length,'完成实验')}
     ${statCard('star','#F2D160',S.stars,'获得星星')}
     ${statCard('medal','#C5B5E0',earned.length,'获得徽章')}
     ${statCard('bulb','#A8E6CF',(S.learned||[]).length+' / '+KNOWN_TOTAL,'学到知识')}</div>
   ${(S.learned||[]).length?(()=>{const lk=S.learned.map(id=>KNOWN_MAP[id]).filter(Boolean);return`<div class="section"><div class="sec-head"><div class="sec-title"><div class="sec-ico" style="background:#A8E6CF">${ic('bulb')}</div><div><h2>我的知识收藏</h2><p>玩游戏时收集到的 ${lk.length} 个科学知识</p></div></div></div>
     <div class="know-grid">${lk.map(k=>`<div class="know-card"><div class="know-ico">${ic(k.sym?'atom':k.short?'planet':k.name==='阳光'?'sun':k.name==='水'?'droplet':'leaf')}</div><div class="know-body"><h4>${k.name}</h4><p>${k.fact}</p></div></div>`).join('')}</div></div>`})():''}
   <div class="section"><div class="sec-head"><div class="sec-title"><div class="sec-ico" style="background:#F2D160">${ic('trophy')}</div><div><h2>我的徽章</h2><p>完成挑战，收集所有徽章吧</p></div></div></div>
     <div class="badge-grid">${BADGES.map(b=>{const got=earned.includes(b.id);return`<div class="badge ${got?'':'locked'}"><div class="bico" style="background:${b.color}">${ic(b.icon)}</div><h4>${b.name}</h4><p>${got?'已获得':b.desc}</p></div>`}).join('')}</div></div>
   <div class="section"><div class="sec-head"><div class="sec-title"><div class="sec-ico" style="background:#A8E6CF">${ic('book')}</div><div><h2>我的观察记录</h2><p>共 ${notes.length} 条 ， 记录人：${S.profileName}</p></div></div></div>
     ${notes.length?`<div class="note-list">${notes.map(x=>`<div class="note-item"><div class="note-head">${ic('flask')} ${x.note.exp}<span class="note-meta">${x.note.author} ， ${x.note.time||'未记录时间'}</span></div><div class="note-text">${x.note.text}</div><button class="note-del" onclick="deleteNote('${x.id}')">${ic('close')} 删除这条</button></div>`).join('')}</div>`:`<div class="empty">${ic('book')}<h3>还没有观察记录</h3><p>去做个实验，写下你的第一个发现吧！</p><button class="btn btn-primary" style="margin-top:14px" onclick="go('lab')">去实验超市</button></div>`}
   </div><div class="footer">每一次动手，都是一次成长 ， 进度已保存在${savedAt}</div>`;
  if(!USER)html=`<div class="hero-account" style="margin:0 0 16px">${ic('info')}<span>${guestHint}</span><button onclick="showAuth('signup')">注册 / 登录</button></div>`+html;
  renderPage(app,html,'我的成长');
};

/* ---------- 9. 暴露内联事件函数 ---------- */
/* 设置弹窗里安静切主题：只存+换色，不跳页重绘 */
function setThemeQuiet(id){
  const t=THEMES.find(x=>x.id===id);
  if(!t)return false;
  if(!themeUnlocked(t))return false;
  S.theme=id;save();applyTheme();
  return true;
}
window.KSL_setThemeQuiet=setThemeQuiet;
window.KSL_themes=()=>THEMES.map(t=>({id:t.id,name:t.name,need:t.need,unlocked:themeUnlocked(t),active:(S.theme||'fresh')===t.id,c1:t.c1,c2:t.c2,c3:t.c3}));
window.KSL_activeOutfit=activeOutfit;
window.chooseOutfit=chooseOutfit;
window.renderPetCompanion=renderPetCompanion;
Object.assign(window,{asNote,noteList,saveNote,deleteNote,setProfileName,setTheme,applyTheme,THEMES,OUTFITS,PETS,selectPet,feedPet,playWithPet,openPetCenter,petLevel,petMood});

/* ---------- 10. 启动 ---------- */
applyTheme();
renderPetCompanion();
renderNav();
if(currentPage!=='home')go('home');

/* 供多语言切换后重绘当前页 */
window.__redrawCurrent=function(){
  try{
    if(currentPage==='exp'&&currentExp){viewExp(document.getElementById('app'));}
    else if(currentPage==='study'){if(window.viewStudy)window.viewStudy(document.getElementById('app'));}
    else if(currentPage==='tasks'){if(window.viewTasks)window.viewTasks(document.getElementById('app'));}
    else go(currentPage);
    if(window.renderNav)renderNav();
    window.scrollTo({top:0,behavior:'instant'});
  }catch(e){}
};
})();
