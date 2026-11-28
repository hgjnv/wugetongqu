/* ============================================================
   功能整合层：源自原版应用的课程地图 / 学习任务 / 科普问答 / 管理视图
   设计语言与绘本风格主程序保持一致，所有数据保存在本机
   ============================================================ */
(function(){
'use strict';
const D=window.ORIG||{};
if(!D.curriculum){console.warn('整合数据未加载');return}

/* ---------- 0. 单元配套教学视频（B站真实BV号，已验证有效） ---------- */
const UNIT_VIDEOS={
  '认识空气':      {bv:'BV1i8411F7XV',title:'认识一袋空气',up:'丰储老师',dur:'18:34',pic:'u01_air'},
  '认识水':        {bv:'BV1LP411n7v8',title:'探究热在水中的传递',up:'没有声音的吉他',dur:'3:31',pic:'u02_water'},
  '周围的植物':    {bv:'BV1sP411G7D1',title:'观察一棵植物',up:'岛游咔',dur:'6:10',pic:'u03_plant'},
  '磁铁':          {bv:'BV1nrUmYcEpe',title:'磁铁的两极',up:'揽月镜科教',dur:'2:14',pic:'u04_magnet'},
  '太阳与影子':    {bv:'BV1VPukeLEfB',title:'探究影子形成的原因',up:'小万兮兮',dur:'1:09',pic:'u05_shadow'},
  '观察小动物':    {bv:'BV1AK411s7pf',title:'观察一种动物',up:'小一科学',dur:'21:48',pic:'u06_animal'},
  '水的三态变化':  {bv:'BV1ot4y1Y7PH',title:'晶体的熔化和凝固',up:'火花学院',dur:'2:22',pic:'u07_state'},
  '溶解':          {bv:'BV1tRYDzWEN6',title:'水能溶解多少物质',up:'揽月镜科教',dur:'3:59',pic:'u08_dissolve'},
  '植物的生长变化':{bv:'BV1No4y1v7Xs',title:'比较种子发芽实验',up:'丰储老师',dur:'21:54',pic:'u09_seed'},
  '声音':          {bv:'BV1Qt4y1c7wH',title:'声音的产生',up:'长亭丫',dur:'1:54',pic:'u10_sound1'},
  '电':            {bv:'BV1L24y177XU',title:'点亮小灯泡',up:'我不是四四',dur:'9:12',pic:'u11_electric'},
  '温度与水的变化':{bv:'BV1r6SHYfENT',title:'水的蒸发和凝结',up:'麦芽兔科教',dur:'6:21',pic:'u12_temp'},
  '力与运动':      {bv:'BV1pt411S7YV',title:'橡皮泥与万吨巨轮的秘密',up:'大潘科学',dur:'2:27',pic:'u14_float'},
  '光':            {bv:'BV1SU4y1J7qx',title:'彩虹是如何形成的',up:'科学探照灯er',dur:'2:19',pic:'u15_light'},
  '天气':          {bv:'BV1jyQ6BKEKY',title:'观测天气：气温有多高',up:'雨声525',dur:'8:32',pic:'u16_weather'},
  '地球表面的变化':{bv:'BV12f4y1E7aQ',title:'小苏打白醋·火山喷发实验',up:'来日可期297',dur:'0:46',pic:'u17_earth'},
  '生物与环境':    {bv:'BV18Y411Y7Xv',title:'食物链和食物网',up:'丰储老师',dur:'19:38',pic:'u18_eco'},
  '工具与机械':    {bv:'BV1K6421c7Jy',title:'杠杆实验操作',up:'小万兮兮',dur:'3:22',pic:'u19_tool'},
  '宇宙':          {bv:'BV1si4y147Bh',title:'太阳系',up:'小六科学',dur:'20:13',pic:'u20_space'},
};
// 同一单元名在不同年级复用（如"声音"出现在三年级和四年级），各年级单独指向
const VIDEO_BY_GRADE={
  '三年级|声音':{bv:'BV1Qt4y1c7wH',title:'声音的产生',up:'长亭丫',dur:'1:54',pic:'u10_sound1'},
  '四年级|声音':{bv:'BV1sP411c7NZ',title:'声音的强弱',up:'长亭丫',dur:'4:12',pic:'u13_sound2'},
};

/* ---------- 0. 状态字段补齐 ---------- */
if(!Array.isArray(S.tasksDone))S.tasksDone=[];
if(!Array.isArray(S.readArticles))S.readArticles=[];
if(!Array.isArray(S.gamesDone))S.gamesDone=[];
if(typeof S.noteCount!=='number')S.noteCount=0;
save();

/* ---------- 1. 补充图标 ---------- */
IC.cloud=`<path d="M6 18a4 4 0 0 1-.4-8A6 6 0 0 1 17 9.5a4.3 4.3 0 0 1-.5 8.5z"/>`;
IC.ruler=`<rect x="2" y="8" width="20" height="8" rx="1.5" transform="rotate(-8 12 12)"/><path d="M7 9v3M12 8.5v3M17 8v3"/>`;

/* ---------- 2. 扩充实验目录（原版中的经典实验，内容为知识卡形式） ---------- */
const FC={matter:'#E8614F',life:'#A8E6CF',space:'#8BB4F7',tech:'#F2D160'};
const EXTRA=[
 {id:'air',name:'空气占据空间',cat:'matter',level:1,time:8,icon:'balloon',color:FC.matter,tagline:'看不见的空气也占地方',
  goal:'把纸团塞进杯底，倒扣入水中，发现空气虽然看不见却真实存在。',
  materials:['透明玻璃杯','纸团','水盆','清水'],
  steps:['把纸团紧紧塞在玻璃杯底部，别留缝。','把杯子口朝下，竖直压进水盆里。','等一会儿，把杯子拿出来摸摸纸团。','把杯子倾斜，看气泡从水里冒出来。'],
  principle:'空气看不见摸不着，却是一种<strong>真实存在的物质，也占据空间</strong>。杯子倒扣入水时，杯中的空气挡住了水，所以纸团不会湿（纸团要塞紧才明显）；把杯子倾斜，空气跑出来，水就进去了。',
  observe:'纸团为什么没有湿？冒出来的气泡是什么？',
  sim:'air',quiz:{q:'杯子倒扣入水后纸团没有湿，主要是因为？',options:['纸团不怕水','杯子里的空气挡住了水','水太少了','纸团会游泳'],answer:1,explain:'杯中的空气占据空间，阻止水进入杯子。'}},
 {id:'magnet',name:'磁铁找朋友',cat:'matter',level:1,time:8,icon:'magnet',color:FC.matter,tagline:'看看磁铁喜欢谁',
  goal:'用磁铁测试不同物品，找出哪些能被吸引。',
  materials:['条形磁铁','铁钉','回形针','铜片','铝片','木片','塑料尺','玻璃球'],
  steps:['先猜一猜，哪些东西会被磁铁吸住。','拿磁铁分别靠近每一样物品。','把结果分成"能吸住"和"吸不住"两类。','再试试隔着一张纸，磁铁还能吸住回形针吗？'],
  principle:'磁铁能吸引<strong>铁一类的材料</strong>，比如铁钉、回形针；<strong>铜片、铝片吸不住</strong>，所以不是所有金属都能被磁铁吸住。（拓展一下：钴和镍也能被吸引。）磁铁有两个磁极，同名磁极相斥、异名磁极相吸，磁力还能穿过纸、玻璃等物体。',
  observe:'能被吸住的东西有什么共同点？',
  sim:'magnet',quiz:{q:'下面哪种物品最可能被磁铁吸住？',options:['木片','铁钉','玻璃球','塑料尺'],answer:1,explain:'铁是磁性材料，能被磁铁吸引。'}},
 {id:'shadow',name:'太阳与影子',cat:'space',level:1,time:8,icon:'sun',color:FC.space,tagline:'影子的长短会变魔术',
  goal:'观察一天中影子的长短和方向变化，理解光沿直线传播。',
  materials:['手电筒','铅笔','白纸','尺子'],
  steps:['把铅笔立在白纸上。','用手电筒从铅笔左边斜着照，量一量影子。','把手电筒移到右边，看看影子朝哪边；再慢慢举高，量一量。','比一比：光源高低怎样影响影子长短？光源换边，影子方向怎么变？'],
  principle:'光沿直线传播。光遇到不透明的物体被挡住，后面就形成了<strong>影子</strong>。影子总在物体背光的一侧：光从左边照，影子在右边；光换到右边，影子也换方向。光源位置越低，影子越长；越高越短。所以早晚影子长，中午影子短。（这一课跟着课本放在"地球与宇宙"单元；光沿直线传播本身属于物质科学里的光现象。）',
  observe:'手电筒举高时，影子发生了什么变化？',
  sim:'shadow',quiz:{q:'一天中影子最短的时候大约是？',options:['早晨','中午','傍晚','半夜'],answer:1,explain:'中午太阳位置最高，光接近直射，影子最短。'}},
 {id:'ice',name:'冰变成水（水的三态）',cat:'matter',level:2,time:10,icon:'snow',color:FC.matter,tagline:'水会变三种模样',
  goal:'观察冰熔化成水、水变成水蒸气的过程，认识三态变化。',
  materials:['冰块','透明杯','温度计','盘子'],
  steps:['把冰块放进透明杯，观察它的样子。','把杯子放在室温下，每隔两分钟记录一次温度。','观察冰全部变成水后，温度有没有继续变化。','在盘子里倒一点水，放到阳光下，看看水慢慢去哪了——这叫蒸发，平时也在悄悄发生。'],
  principle:'水有固态（冰）、液态（水）、气态（水蒸气）三种状态。冰吸热<strong>熔化</strong>成水，水吸热<strong>汽化</strong>成水蒸气。<strong>蒸发平时也在发生，沸腾要加热到沸点才剧烈汽化。</strong>反过来，水蒸气遇冷会凝结成水，水遇冷会凝固成冰。冰熔化时温度保持在 0℃ 不变。',
  observe:'冰熔化的时候，温度计读数有什么特别之处？',
  sim:'threestate',quiz:{q:'冰正在熔化时，温度会怎样？',options:['一直升高','保持在0℃不变','一直降低','先升后降'],answer:1,explain:'冰是晶体，熔化过程中温度保持在熔点0℃不变。'}},
 {id:'water',name:'观察水的沸腾',cat:'matter',level:2,time:10,icon:'droplet',color:FC.matter,tagline:'100℃ 的秘密',
  goal:'测量水沸腾前后的温度变化，发现沸腾时温度保持不变。',
  materials:['烧杯','水','温度计','酒精灯（成人操作）','记录表'],
  steps:['在烧杯里倒入半杯水，插入温度计。','在老师指导下加热，每分钟记录一次温度。','水冒出大量气泡、翻滚起来时，继续记录3分钟。','画出温度随时间变化的曲线。'],
  principle:'水受热达到沸点（标准大气压下约 <strong>100℃</strong>）就会沸腾。高山上气压低，沸点也会低于 100℃。沸腾是剧烈的汽化现象，此时水继续吸热，但温度保持不变，热量用来把水变成水蒸气。<strong>安全提醒：酒精灯必须请老师或家长来点，同学不要自己操作火源。</strong>',
  observe:'水沸腾后，温度还在继续升高吗？',
  sim:'boil',quiz:{q:'水沸腾后继续加热，温度会怎样？',options:['继续升高','保持不变','逐渐降低','忽高忽低'],answer:1,explain:'沸腾时水继续吸热，但温度保持在沸点不变。'}},
 {id:'dissolve',name:'溶解快慢大比拼',cat:'matter',level:2,time:10,icon:'drop2',color:FC.matter,tagline:'怎样让糖化得更快',
  goal:'用控制变量法研究水温、搅拌、颗粒大小对溶解快慢的影响。',
  materials:['白糖','糖粉（更细）','透明杯','热水','冷水','玻璃棒','秒表'],
  steps:['同样多的水，一杯热一杯冷，同时放入等量白糖，比一比谁先化完。','同样温度的水，一杯搅拌一杯不搅拌，再比一次。','把糖换成颗粒更小的糖粉，重复实验。','每次只改变一个条件，记录所需时间。'],
  principle:'影响溶解快慢的因素有<strong>水温、是否搅拌、颗粒大小</strong>。水温越高、搅拌越快、颗粒越小，溶解就越快。研究其中一个因素时，其他条件必须保持相同，这叫<strong>控制变量法</strong>。演示里的秒数是示意值；"溶得快"说的是速度，不等于"能溶得更多"。',
  observe:'哪个条件对溶解快慢影响最大？',
  sim:'dissolve',quiz:{q:'研究"搅拌是否加快溶解"时，应该？',options:['同时改变水温和搅拌','只改变搅拌，其他条件相同','把所有条件都改掉','一杯多放糖、一杯少放糖'],answer:1,explain:'对照实验要控制变量，一次只改变一个因素。'}},
 {id:'e05',name:'观察一杯水',cat:'matter',level:1,time:6,icon:'drop2',color:FC.matter,tagline:'从一杯水开始认识科学',
  goal:'用看、闻、换容器、晃动等方法观察水的基本特征。',
  materials:['透明杯','清水','不同形状的容器'],
  steps:['把水倒进透明杯，观察它有没有颜色。','闻一闻（用手轻轻扇闻），水有没有气味。','把水倒进不同形状的杯子，看它是什么形状。','轻轻晃动杯子，观察水怎样流动。'],
  principle:'纯净的水<strong>没有颜色、没有气味、透明、会流动</strong>，而且没有固定形状，会随容器改变形状。闻气味时要用手轻轻扇闻，别把鼻子凑到容器口直接闻；实验室里的水也不能随便喝。',
  observe:'水倒进不同形状的杯子后，形状变了吗？',
  sim:'observe',quiz:{q:'下面哪一项不是水的特征？',options:['透明','会流动','有固定形状','没有气味'],answer:2,explain:'水没有固定形状，会随容器改变。'}},
 {id:'e13',name:'导体与绝缘体检测',cat:'tech',level:1,time:8,icon:'battery',color:FC.tech,tagline:'谁能让电流通过',
  goal:'用简单电路检测常见物品是否容易导电。',
  materials:['电池','小灯泡','导线','铜丝','橡皮','塑料尺','干燥木筷','铁钉'],
  steps:['先连接一个简单电路，留出两个检测端点。','把铜丝接在两端之间，观察灯泡是否亮起。','依次换成橡皮、塑料尺、木筷、铁钉。','把结果分成导体和绝缘体两类。'],
  principle:'容易导电的物体叫<strong>导体</strong>，如金属、人体、大地；不容易导电的叫<strong>绝缘体</strong>，如橡皮、塑料、干燥的木头。检测时只能用电池，绝对不能触碰家里的插座。',
  observe:'哪些物品让灯泡亮了起来？',
  sim:'conductor',quiz:{q:'下面哪种物品是导体？',options:['橡皮','塑料尺','铜丝','干燥木筷'],answer:2,explain:'金属铜是良导体，容易导电。'}},
 {id:'weather',name:'我是天气观测员',cat:'space',level:1,time:10,icon:'cloud',color:FC.space,tagline:'记录天空的变化',
  goal:'认识气温、风向、降水量等气象要素，学习用图表记录天气。',
  materials:['温度计','风向标（或纸条）','雨量筒','记录表'],
  steps:['每天固定时间到户外测量气温。','用纸条判断风向，观察云的多少。','下雨后用雨量筒量一量降水量。','把一周的数据画成柱状图或折线图。'],
  principle:'天气可以用<strong>气温、风向、降水量、云量</strong>等来描述。降水量多少毫米，指的是雨水在平地上积起来的深度；风向说的是风从哪个方向吹来，比如"北风"是从北边吹向南边。坚持用统一的方法观测和记录，再画成统计图表，就能看出天气变化的规律。"今天下雨"是天气，"这里夏天多雨"才是气候。',
  observe:'这一周的气温是怎样变化的？',
  sim:'weather',quiz:{q:'下面哪一项不属于天气观测的内容？',options:['气温','风向','降水量','月相'],answer:3,explain:'天气观测记录气温、风向、降水量、云量等气象要素；月相属于天文观测。'}},
 {id:'lever',name:'撬起大石头（杠杆）',cat:'tech',level:2,time:10,icon:'ruler',color:FC.tech,tagline:'小力气撬动大石头',
  goal:'认识杠杆的支点、动力点和阻力点，理解省力原理。',
  materials:['小木块（支点）','硬纸板','书本','橡皮'],
  steps:['把木块垫在硬纸板下面，做成一根杠杆。','在纸板一端放上书本当重物。','按住另一端向下压，试试能否撬起书本。','把支点向重物移动，再试一次，比较用力大小。'],
  principle:'杠杆有<strong>支点、动力点、阻力点</strong>三个要素。动力×动力臂 = 阻力×阻力臂。支点离重物越近、离用力点越远，就越省力。撬棒、剪刀、跷跷板都用到了杠杆原理。',
  observe:'支点移到哪里时最省力？',
  sim:'lever',quiz:{q:'使用杠杆想更省力，应该让？',options:['动力臂长一些','动力臂短一些','阻力臂长一些','支点移到正中间'],answer:0,explain:'动力×动力臂=阻力×阻力臂，动力臂越长（支点越靠近重物）就越省力。'}},
 {id:'solar',name:'太阳系排排队',cat:'space',level:1,time:6,icon:'planet',color:FC.space,tagline:'八大行星的顺序',
  goal:'记住八大行星由近及远的排列顺序。',
  materials:['八张行星卡片','一张太阳卡片'],
  steps:['把太阳卡片放在桌子一端。','把八大行星卡片打乱顺序。','按离太阳由近到远排成一排。','对照正确顺序检查，错的重新排一次。'],
  principle:'太阳系有八大行星，由近到远依次是：<strong>水星、金星、地球、火星、木星、土星、天王星、海王星</strong>。可以记成口诀"水金地火木土天海"。地球是我们共同的家园。',
  observe:'地球排在第几位？它的邻居是谁？',
  sim:'solar',quiz:{q:'八大行星中离太阳最近的是？',options:['金星','水星','地球','火星'],answer:1,explain:'水星是离太阳最近的行星。'}},
 {id:'e21',name:'日食与月食',cat:'space',level:2,time:10,icon:'moon',color:FC.space,tagline:'三个天体的影子游戏',
  goal:'了解日食和月食形成时太阳、地球、月亮的位置关系。',
  materials:['手电筒','大球（地球）','小球（月亮）'],
  steps:['关灯，用手电筒当太阳照射大球。','把小球放在太阳和地球之间，观察地球上的影子——这是日食。','把小球移到地球背向太阳的一侧，观察小球——这是月食。','画一画两种情况下三个天体的位置。'],
  principle:'<strong>日食</strong>是月亮运行到太阳和地球之间，挡住了太阳光；<strong>月食</strong>是地球运行到太阳和月亮之间，地球的影子落在月亮上。观察日食必须使用专业滤光片，绝对不能用眼睛直接看太阳。',
  observe:'日食和月食时，三个天体的位置有什么不同？',
  sim:'eclipse',quiz:{q:'发生日食时，三个天体的位置关系是？',options:['太阳—地球—月亮','太阳—月亮—地球','地球—太阳—月亮','月亮—地球—太阳'],answer:1,explain:'日食时月亮位于太阳和地球之间，挡住太阳光。'}},
 {id:'e24',name:'滑轮与斜面',cat:'tech',level:2,time:10,icon:'gear',color:FC.tech,tagline:'省力的好帮手',
  goal:'认识定滑轮、动滑轮和斜面的作用。',
  materials:['滑轮','细绳','重物','木板','书本'],
  steps:['把滑轮固定在高处，挂上绳子，体验定滑轮。','把滑轮挂在重物上，体验动滑轮。','用木板搭一个斜面，把重物推上去。','比较直接提升和用斜面时用力有什么不同。'],
  principle:'<strong>定滑轮</strong>能改变用力方向但不省力；<strong>动滑轮</strong>能省一半力但不能改变方向；<strong>斜面</strong>越平缓越省力，但要多走距离。这些简单机械都是人们劳动的好帮手。',
  observe:'哪种方法让搬重物最轻松？',
  sim:'machine',quiz:{q:'关于定滑轮，下面说法正确的是？',options:['能省一半力','能改变用力方向','既省力又改变方向','完全没用'],answer:1,explain:'定滑轮不省力，但能改变用力方向。'}},
];
const have=new Set(EXPS.map(e=>e.id));
EXTRA.forEach(e=>{if(!have.has(e.id))EXPS.push(e)});

/* ---------- 3. 扩充科普文章（保留原有4篇，加入原版精选12篇） ---------- */
const articleIds=new Set(ARTICLES.map(a=>a.id));
const OWN_QUIZ={
 a1:[{q:'月亮看起来一直跟着我们走，主要是因为？',options:['月亮在跟着人移动','月亮离我们非常远','月亮会自己发光','人在原地没动'],answer:1,explain:'月亮离我们约38万公里，人走几步几乎不改变观察方向，所以感觉它一直跟着。'}],
 a2:[{q:'植物白天进行光合作用，主要放出哪种气体？',options:['二氧化碳','氧气','氮气','水蒸气'],answer:1,explain:'光合作用吸收二氧化碳、放出氧气。'}],
 a3:[{q:'冰能浮在水面上，是因为冰的密度？',options:['比水大','比水小','和水一样','无法比较'],answer:1,explain:'水结冰后体积变大、密度变小，所以冰能浮在水面上。'}],
 a4:[{q:'猫的眼睛在暗处发亮，靠的是眼球后面的什么结构？',options:['瞳孔','照膜','睫毛','晶状体'],answer:1,explain:'照膜像小镜子一样把光线反射回来，让夜行动物在昏暗中看得更清楚。'}],
};
ARTICLES.forEach(a=>{if(!a.quiz&&OWN_QUIZ[a.id])a.quiz=OWN_QUIZ[a.id]});
(D.articles||[]).forEach(a=>{if(!articleIds.has(a.id))ARTICLES.push(a)});

/* ---------- 4. 每日 / 每周随机实验任务 ---------- */
// 用日期做种子，保证同一天/同一周任务稳定，跨天/跨周自动换新
function seedHash(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
function dateKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function weekKey(d){
  const t=new Date(d.getFullYear(),d.getMonth(),d.getDate());
  const day=(t.getDay()+6)%7; // 周一为一周起点
  t.setDate(t.getDate()-day);
  return 'W'+dateKey(t);
}
function pickExp(seed){
  if(!EXPS||!EXPS.length)return null;
  const i=seedHash(seed)%EXPS.length;
  return EXPS[i];
}
// 用种子洗牌，一次抽 n 个不重复的实验；exclude 里的实验会被排除
function pickExps(seed,n,exclude){
  if(!EXPS||!EXPS.length)return [];
  let pool=EXPS.filter(e=>!(exclude||[]).includes(e.id));
  if(pool.length<n)pool=EXPS.slice();
  const arr=pool.slice();
  let s=seedHash(seed);
  const rnd=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
  for(let i=arr.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));const t=arr[i];arr[i]=arr[j];arr[j]=t}
  return arr.slice(0,n);
}
function makeTasks(){
  const now=new Date();
  const dKey=dateKey(now),wKey=weekKey(now);
  const daily=pickExps('daily-'+dKey,2);
  const weekly=pickExps('weekly-'+wKey,5,daily.map(e=>e.id));
  const list=[];
  daily.forEach((e,i)=>list.push({
    id:'daily-'+dKey+'-'+i,name:'今日实验'+(i+1)+' · '+e.name,
    desc:'今天来挑战「'+e.name+'」：'+e.tagline+'。做完记得写下你的发现。',
    due:'今天',kind:'exp',target:e.id,star:5,exp:e
  }));
  weekly.forEach((e,i)=>list.push({
    id:'weekly-'+wKey+'-'+i,name:'本周实验'+(i+1)+' · '+e.name,
    desc:'这周的长线任务：「'+e.name+'」。'+e.tagline+'，找个时间慢慢做，观察过程中的小变化。',
    due:'本周',kind:'exp',target:e.id,star:8,exp:e
  }));
  return list;
}
let TASKS=makeTasks();
function refreshTasks(){TASKS=makeTasks()}
function taskDone(t){return S.tasksDone.includes(t.id)||(t.kind==='exp'&&S.done.includes(t.target))||(t.kind==='article'&&S.readArticles.includes(t.target))}
function finishTask(id,auto){
  const t=TASKS.find(x=>x.id===id);if(!t||taskDone(t))return;
  if(!S.tasksDone.includes(id))S.tasksDone.push(id);
  save();addStars(t.star,auto?'任务自动完成！':'任务完成啦！');checkBadges(true);
}

/* ---------- 5. 导航 / 角色 / 徽章 ---------- */
NAV.length=0;
NAV.push({id:'home',name:'乐园首页',icon:'home'},
         {id:'study',name:'科学课程',icon:'book'},
         {id:'lab',name:'实验超市',icon:'flask'},
         {id:'articles',name:'科普乐园',icon:'book'},
         {id:'games',name:'科学游戏',icon:'game'},
         {id:'tasks',name:'我的任务',icon:'puzzle'},
         {id:'me',name:'我的成长',icon:'user'});
BADGES.push(
 {id:'lamp',name:'点灯小能手',desc:'点亮小灯泡',icon:'bulb',color:'#F2D160'},
 {id:'reader',name:'科普小读者',desc:'读完3篇科普文章',icon:'book',color:'#8BB4F7'},
 {id:'gamer',name:'游戏通关王',desc:'完成3个小游戏',icon:'game',color:'#E8614F'},
 {id:'observer',name:'观察小达人',desc:'写下5条观察记录',icon:'eye',color:'#A8E6CF'}
);

/* ---------- 6. 视图：学习地图 ---------- */
let studyGrade='三年级';
function studyVideo(grade,u){
  return VIDEO_BY_GRADE[grade+'|'+u.name]||UNIT_VIDEOS[u.name]||null;
}
function viewStudy(app){
  const grades=(D.curriculum||[]).map(g=>g.grade);
  if(!grades.includes(studyGrade))studyGrade=grades[0]||'三年级';
  const g=(D.curriculum||[]).find(x=>x.grade===studyGrade)||{units:[]};
  let s=`<div class="page"><div class="sec-head"><div class="sec-title"><div class="sec-ico" style="background:#C5B5E0">${ic('book')}</div><div><h2>我的科学课</h2><p>先看教学视频，再自己动手试一试</p></div></div></div>
   <div class="grade-tabs">${grades.map(x=>`<button class="grade-tab ${x===studyGrade?'active':''}" onclick="setStudyGrade('${x}')">${x}</button>`).join('')}</div>`;
  g.units.forEach((u,i)=>{
    const EXP_ALIAS={e04:'seed',e14:'sound',float:'sink-float',e22:'volcano',e23:'ice',e25:'ecosystem'};
    const linked=(u.exps||[]).map(id=>EXP_ALIAS[id]||id).map(id=>EXPS.find(e=>e.id===id)).filter(Boolean);
    const learned=linked.length?linked.some(e=>S.done.includes(e.id)):false;
    const vid=studyVideo(studyGrade,u);
    const uid=studyGrade+'-'+i;
    s+=`<div class="panel panel-pad unit-card">
      <div class="unit-head"><div><span class="field-chip">${u.field}</span><h3>${u.name}</h3></div>
        <span class="mastery ${learned?'ok':''}">${learned?'已学 ， 掌握度 100 分':'未学 ， 去做一个实验吧'}</span></div>
      <div class="kp-list">${(u.points||[]).map(p=>`<span class="kp-chip ${learned?'ok':''}">${learned?ic('check'):ic('sparkle')}${p}</span>`).join('')}</div>
      ${vid?`<div class="unit-video">
        <button class="vid-toggle" onclick="toggleVideo('${uid}')">${ic('play')} <span>看视频学一学：${vid.title}</span> ${ic('arrow')}</button>
        <div class="vid-panel" id="vid-${uid}" style="display:none">
          <div class="vid-frame" id="frame-${uid}">
            <img class="vid-cover" src="assets/videos/${vid.pic}.jpg" alt="${vid.title}">
            <button class="vid-play" onclick="playVideo('${uid}','${vid.pic}')">${ic('play')} <span>播放视频</span></button>
          </div>
          <div class="vid-meta"><span>${ic('user')} ${vid.up}</span><span>${ic('clock')||''} ${vid.dur}</span>
            <span>${ic('check')} 本机离线课程</span></div>
          <div class="vid-try">${ic('flask')} <b>看完自己动手试一试</b>：用家里的安全材料，照着实验步骤做一遍，把你的发现写到「观察记录」里。</div>
        </div>
      </div>`:''}
      ${linked.length?`<div class="unit-exps">${linked.map(e=>`<button class="mini-cta" onclick="openExp('${e.id}')">${ic(e.icon)} ${e.name} ${ic('arrow')}</button>`).join('')}</div>`:''}
    </div>`;
  });
  s+=`<div class="footer">课程依据义务教育小学科学课程标准（2022版）整理。视频封面已随项目保存在本机；本地视频文件存在时会直接离线播放。</div></div>`;
  app.innerHTML=s;
}
function toggleVideo(uid){
  const el=document.getElementById('vid-'+uid);
  if(!el)return;
  const btn=el.closest('.unit-video')?.querySelector('.vid-toggle');
  if(el.style.display==='none'){
    el.style.display='block';
    if(btn)btn.classList.add('open');
  }else{el.style.display='none';if(btn)btn.classList.remove('open')}
}
function playVideo(uid,pic){
  const frame=document.getElementById('frame-'+uid);
  if(!frame||frame.querySelector('video'))return;
  frame.innerHTML=`<video controls playsinline preload="metadata" poster="assets/videos/${pic}.jpg">
    <source src="assets/videos/${pic}.mp4" type="video/mp4">
    <source src="assets/videos/${pic}.webm" type="video/webm">
    当前浏览器无法播放这个本地视频。
  </video>
  <div class="vid-offline" hidden>${ic('info')}<b>本地视频文件尚未放入</b><span>把 ${pic}.mp4 放进 assets/videos 文件夹后，刷新页面即可离线播放。</span></div>`;
  const video=frame.querySelector('video');
  if(!video)return;
  const sources=video.querySelectorAll('source');
  let sourceErrors=0;
  sources.forEach(source=>source.addEventListener('error',()=>{
    sourceErrors++;
    if(sourceErrors!==sources.length)return;
    video.hidden=true;
    const offline=frame.querySelector('.vid-offline');
    if(offline)offline.hidden=false;
  }));
  video.addEventListener('error',()=>{
    video.hidden=true;
    const offline=frame.querySelector('.vid-offline');
    if(offline)offline.hidden=false;
  });
}
function setStudyGrade(g){studyGrade=g;viewStudy(document.getElementById('app'))}

/* ---------- 7. 视图：我的任务 ---------- */
function viewTasks(app){
  refreshTasks(); // 跨天/跨周自动换任务
  const done=TASKS.filter(taskDone).length;
  const now=new Date();
  const dateStr=(now.getMonth()+1)+'月'+now.getDate()+'日';
  let s=`<div class="page"><div class="sec-head"><div class="sec-title"><div class="sec-ico" style="background:#F2D160">${ic('puzzle')}</div><div><h2>我的任务</h2><p>每天 2 个实验，本周 5 个实验，做完自动打勾领星星</p></div></div>
    <span class="task-progress">已完成 ${done}/${TASKS.length}</span></div>
    <div class="task-intro">今天是 ${dateStr} · 今日任务每天 0 点换新，本周任务每周一换新</div>`;
  [{key:'daily',title:'今日任务 · 2 个',sub:'每天 0 点换新'},
   {key:'weekly',title:'本周任务 · 5 个',sub:'每周一换新'}].forEach(g=>{
    const items=TASKS.filter(t=>t.id.indexOf(g.key)===0);
    if(!items.length)return;
    const dn=items.filter(taskDone).length;
    s+=`<div class="task-group"><div class="task-group-head"><div><h3>${g.title}</h3><span>${g.sub}</span></div><span class="task-group-count">${dn}/${items.length} 完成</span></div><div class="task-grid">`;
    items.forEach(t=>{
      const ok=taskDone(t), e=t.exp||EXPS.find(x=>x.id===t.target);
      const daily=g.key==='daily';
      s+=`<div class="task-card task-exp ${ok?'done':''}">
        <div class="task-top"><span class="task-icon" style="background:${e&&e.color||'#F2D160'}">${ic(e&&e.icon||'flask')}</span><span class="task-due ${daily?'today':''}">${t.due}</span></div>
        <h3>${t.name}</h3><p>${t.desc}</p>
        <div class="task-actions">
          <button class="mini-cta" onclick="openExp('${t.target}')">${ic('flask')} 去做实验</button>
          ${ok?`<span class="task-ok">${ic('check')} 已完成 +${t.star}★</span>`:`<span class="task-star">完成 +${t.star}★</span>`}
        </div></div>`;
    });
    s+=`</div></div>`;
  });
  s+=`<div class="footer">任务按日期随机抽取，做完实验自动完成并领星星；进度登录账号后跟着账号走</div></div>`;
  app.innerHTML=s;
}

/* ---------- 9. 覆盖原有函数（保留原逻辑，仅做增量增强） ---------- */
const _go=go;
go=function(page){
  if(page==='lab'){filterCat='all';searchTerm=''}
  if(page==='study'){viewStudy(document.getElementById('app'));currentPage=page;S.lastPage=page;save();renderNav();window.scrollTo({top:0,behavior:'instant'});return}
  if(page==='tasks'){viewTasks(document.getElementById('app'));currentPage=page;S.lastPage=page;save();renderNav();window.scrollTo({top:0,behavior:'instant'});return}
  _go(page);
};
const _checkBadges=checkBadges;
checkBadges=function(show){
  const earned=[];
  if(S.done.length>=1)earned.push('first');
  if(S.done.length>=3)earned.push('three');
  if(S.done.length>=5)earned.push('five');
  if(S.done.length>=EXPS.length)earned.push('all');
  if(S.quizCorrect>=14)earned.push('quiz');
  if(S.noteCount>=1)earned.push('note');
  if(S.done.includes('circuit'))earned.push('lamp');
  if(S.readArticles.length>=3)earned.push('reader');
  if(S.gamesDone.length>=3)earned.push('gamer');
  if(S.noteCount>=5)earned.push('observer');
  const prev=JSON.parse(localStorage.getItem(KEY+'_badges')||'[]');
  const fresh=earned.filter(b=>!prev.includes(b));
  localStorage.setItem(KEY+'_badges',JSON.stringify(earned));
  if(show&&fresh.length){const b=BADGES.find(x=>x.id===fresh[0]);if(b){confetti();toast('获得徽章：'+b.name)}}
};
const _initSim=initSim;
initSim=function(type){
  if(type==='read'&&currentExp){
    const st=document.getElementById('simStage'),ct=document.getElementById('simControls');
    if(!st)return;
    st.className='sim-stage scene-read';
    st.innerHTML=`<div class="read-scene"><div class="read-art">${ic(currentExp.icon)}</div><div class="read-caption">${currentExp.observe}</div></div>`;
    ct.innerHTML=`<button class="btn btn-primary" onclick="simFeedback('${currentExp.observe.replace(/'/g,"\\'")} 想一想，再看看下面的科学原理！')">${ic('bulb')} 想一想</button>`;
    return;
  }
  _initSim(type);
};
const _saveNote=saveNote;
saveNote=function(id){
  const box=document.getElementById('noteArea');const v=box?box.value.trim():'';
  if(v&&!S.notes[id]){S.noteCount=(S.noteCount||0)+1;save()}
  _saveNote(id);checkBadges(true);
};
const _completeExp=completeExp;
completeExp=function(id){
  const r=_completeExp(id);
  if(r){TASKS.forEach(t=>{if(t.kind==='exp'&&t.target===id&&!S.tasksDone.includes(t.id)){S.tasksDone.push(t.id);save();toast('任务完成啦！')}});checkBadges(true)}
  return r;
};
const _addStars=addStars;
addStars=function(n,msg){
  if(msg&&msg.indexOf('记忆翻翻乐通关')>=0&&!S.gamesDone.includes('memory')){S.gamesDone.push('memory');save()}
  _addStars(n,msg);
};
const _modal=modal;
modal=function(title,body,wide){
  let g=null;
  if(title==='闯关完成！')g='quiz';
  else if(title==='分类完成！')g='sort';
  if(g&&!S.gamesDone.includes(g)){S.gamesDone.push(g);save();setTimeout(()=>checkBadges(true),50)}
  return _modal(title,body,wide);
};

/* ---------- 10. 科普文章：带小测验与"读完"记录 ---------- */
let readQuizState={};
readArticle=function(id){
  const a=ARTICLES.find(x=>x.id===id);if(!a)return;
  readQuizState={idx:0,right:0};
  const read=S.readArticles.includes(id);
  const quizHtml=(a.quiz&&a.quiz.length)?`<div class="article-quiz" id="artQuiz">
      <div class="quiz-q"><h3>${ic('question')} 读一读，考考自己</h3>${quizQuestion(a,0)}</div></div>`:'';
  modal(a.title,`<div style="margin-bottom:16px"><span class="d-tag" style="background:var(--lavender-soft)">${a.type}</span>
      <span class="d-tag">${a.readMinutes} 分钟读完</span>${read?`<span class="d-tag">${ic('check')} 已读完</span>`:''}</div>
    <div class="article-body">${a.body}</div>
    ${a.source?`<div class="reading-meta">资料来源：${a.source} ， 审核：${a.reviewer||'科学老师'}</div>`:''}
    ${quizHtml}
    <div class="btn-row" style="margin-top:18px"><button class="btn ${read?'btn-ghost':'btn-green'}" onclick="markArticleRead('${id}')">${read?ic('check')+' 已经读完啦':ic('book')+' 我读完啦 +5★'}</button>
    <button class="btn btn-ghost" onclick="closeModal()">关闭</button></div>`,true);
};
function quizQuestion(a,i){
  const q=a.quiz[i];
  return `<h3>${i+1}/${a.quiz.length} ${q.q}</h3><div id="artOpts">${q.options.map((o,x)=>`<button class="opt" onclick="answerArticleQuiz('${a.id}',${i},${x},${q.answer})"><span class="ok">${'ABCD'[x]}</span>${o}</button>`).join('')}</div><div id="artExpl"></div>`;
}
function answerArticleQuiz(id,i,chosen,answer){
  const a=ARTICLES.find(x=>x.id===id),q=a.quiz[i];
  document.querySelectorAll('#artOpts .opt').forEach((b,x)=>{b.disabled=true;if(x===answer)b.classList.add('correct');if(x===chosen&&chosen!==answer)b.classList.add('wrong')});
  if(chosen===answer)readQuizState.right++;
  document.getElementById('artExpl').innerHTML=`<div class="principle-box" style="margin-top:12px">${chosen===answer?'答对啦！':'再想一想~'} ${q.explain}${i+1<a.quiz.length?`<button class="btn btn-primary" style="margin-top:12px" onclick="document.getElementById('artQuiz').querySelector('.quiz-q').innerHTML=quizQuestion(ARTICLES.find(x=>x.id==='${id}'),${i+1})">下一题 ${ic('arrow')}</button>`:`<div style="margin-top:10px;font-weight:800;color:var(--ink)">小测验完成：答对 ${readQuizState.right}/${a.quiz.length} 题</div>`}</div>`;
}
function markArticleRead(id){
  if(!S.readArticles.includes(id)){
    S.readArticles.push(id);save();addStars(5,'读完一篇科普！');
    TASKS.forEach(t=>{if(t.kind==='article'&&t.target===id&&!S.tasksDone.includes(t.id)){S.tasksDone.push(t.id);save()}});
    checkBadges(true);
  }else toast('这篇文章已经读过啦');
  closeModal();
}

/* ---------- 11. 首页增加"今天做什么" ---------- */
const _viewHome=viewHome;
viewHome=function(app){
  _viewHome(app);
  const root=document.getElementById('app');if(!root)return;
  refreshTasks();
  const pending=TASKS.filter(t=>!taskDone(t)).slice(0,2);
  const box=document.createElement('div');
  box.className='section';
  box.innerHTML=`<div class="sec-head"><div class="sec-title"><div class="sec-ico" style="background:#F2D160">${ic('puzzle')}</div><div><h2>今天做什么</h2><p>每天随机一个实验，做完点亮科学之星</p></div></div>
      <button class="more-link" onclick="go('tasks')">全部任务 ${ic('arrow')}</button></div>
    <div class="task-grid">${(pending.length?pending:TASKS.slice(0,2)).map(t=>{const e=t.exp||EXPS.find(x=>x.id===t.target);const daily=t.id.indexOf('daily')===0;return `<div class="task-card ${taskDone(t)?'done':''}">
      <div class="task-top"><span class="task-icon" style="background:${e&&e.color||'#F2D160'}">${ic(e&&e.icon||'flask')}</span><span class="task-due ${daily?'today':''}">${t.due}</span></div>
      <h3>${t.name}</h3><p>${t.desc}</p><div class="task-actions"><button class="mini-cta" onclick="openExp('${t.target}')">${ic('flask')} 去做实验</button>${taskDone(t)?`<span class="task-ok">${ic('check')} 已完成</span>`:''}</div>
      </div>`}).join('')}</div>`;
  const page=root.querySelector('.page')||root;
  const footer=page.querySelector('.footer');
  if(footer)page.insertBefore(box,footer);else page.appendChild(box);
};

/* ---------- 12. 帮助说明 ---------- */
/* 帮助内容已统一写在 index.html 的 showHelp 里（含学习地图/我的任务/数据说明），此处不再追加，避免重复 */

/* ---------- 13. 暴露给内联事件使用的函数 ---------- */
Object.assign(window,{viewStudy,setStudyGrade,toggleVideo,playVideo,viewTasks,finishTask,
  quizQuestion,answerArticleQuiz,markArticleRead,taskDone,TASKS,
  seedHash,dateKey,weekKey,pickExp,pickExps,makeTasks,refreshTasks});

/* ---------- 14. 用新导航重新渲染 ---------- */
checkBadges(false);
renderNav();
go(S.lastPage&&['study','tasks'].includes(S.lastPage)?S.lastPage:'home');
})();
