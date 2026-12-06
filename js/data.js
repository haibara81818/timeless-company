/* 拾光伴 · 数据层
 * 老人档案、老乡地图、小事卡、演示剧本。
 * 全部为本地模拟数据，不联网。
 */

const ELDER = {
  name: "王秀兰",
  age: 72,
  hometown: "四川自贡",
  building: "18 楼",
  family: "女儿小敏，在南山上班",
  likes: ["听戏", "腌菜", "桂花"],
  memory: [
    { text: "想吃槐花", when: "三天前" },
    { text: "腿有点疼", when: "昨天" },
    { text: "想给小敏打电话", when: "上周" }
  ]
};

const PLACES = [
  {
    id: "guihua",
    name: "楼下桂花树",
    walk: 3,
    tag: "熟悉",
    why: "每年这个时候都开，她闻得出来",
    x: 30, y: 56
  },
  {
    id: "chuan",
    name: "李记川菜馆",
    walk: 8,
    tag: "同乡",
    why: "老板自贡人，你们说一样的话",
    x: 70, y: 42
  },
  {
    id: "market",
    name: "西门菜市场",
    walk: 12,
    tag: "家乡菜",
    why: "有折耳根，早上最新鲜",
    x: 20, y: 36
  },
  {
    id: "chess",
    name: "小区棋桌",
    walk: 6,
    tag: "有人",
    why: "下午三点，老周他们都在",
    x: 64, y: 70
  }
];

/* 五级退让：level 4 出门 → 0 只陪 */
const TASKS = [
  {
    level: 4,
    title: "下楼摘槐花",
    minutes: 20,
    place: "guihua",
    line: "奶奶，楼下槐花开了，去摘点？",
    detail: "带个塑料袋，够得着就摘，够不着就看看。",
    finish: "摘了一小袋槐花"
  },
  {
    level: 3,
    title: "到阳台上闻闻",
    minutes: 5,
    place: "guihua",
    line: "那咱上阳台闻闻？就站一会儿。",
    detail: "不用下楼，开窗站两分钟也算。",
    finish: "在阳台站了一会儿"
  },
  {
    level: 2,
    title: "泡杯槐花茶",
    minutes: 10,
    place: null,
    line: "那我给您泡杯茶，您坐着，我放段《锁麟囊》。",
    detail: "水烧上，茶叶在第二个柜子。",
    finish: "喝了杯茶，听了半出戏"
  },
  {
    level: 1,
    title: "听段《锁麟囊》",
    minutes: 15,
    place: null,
    line: "要不我把上次那段《锁麟囊》再放一遍？",
    detail: "就听“春秋亭外风雨暴”那一段。",
    finish: "听了一段戏"
  },
  {
    level: 0,
    title: "不说话，我在",
    minutes: 0,
    place: null,
    line: "那我就在这儿，您歇着。",
    detail: "不提问，不劝，记录一下今天的状态。",
    finish: "安静地待了一下午"
  }
];

/* 演示剧本：每一步推进状态并切换界面 */
const SCRIPT = [
  {
    step: 1,
    time: "20:30",
    title: "刷了 42 分钟",
    narration: "晚上八点半，王奶奶已经刷了 42 分钟短视频。看山算了一下，现在可以开口。",
    action: "propose",
    level: 4,
    view: "elder"
  },
  {
    step: 2,
    time: "20:31",
    title: "第一次拒绝",
    narration: "“懒得动。”——被拒绝一次。看山不劝，退一级：从下楼，退到阳台。",
    action: "reject",
    view: "elder"
  },
  {
    step: 3,
    time: "20:32",
    title: "再退一级",
    narration: "还是不想动。再退一级：泡杯茶，听段戏。这次她点了头。",
    action: "reject",
    view: "elder"
  },
  {
    step: 4,
    time: "20:33",
    title: "接受，并且完成",
    narration: "她坐着听戏。看山把这段记下来：今天听了《锁麟囊》，心情不错。",
    action: "accept",
    view: "elder"
  },
  {
    step: 5,
    time: "次日 15:00",
    title: "健康数据进来",
    narration: "第二天下午三点，步数只有 180。看山没提“运动”，只说走到桂花树就回来。",
    action: "propose",
    level: 4,
    view: "elder",
    health: { steps: 180 }
  },
  {
    step: 6,
    time: "次日 15:20",
    title: "出门，打卡",
    narration: "她真的下楼了。打卡之后，这条记录会进回忆，也会进子女的周报。",
    action: "accept",
    view: "elder"
  },
  {
    step: 7,
    time: "周日晚上",
    title: "子女收到一句话",
    narration: "小敏收到的不是折线图，是一句话：妈妈这周走了 1.2 万步，比上周多 3000。",
    action: "report",
    view: "family"
  }
];



/* 本周小区活动：补上 L3“查到时间”这一格 */
const ACTIVITIES = [
  { day: "周二", time: "9:00", name: "合唱队", place: "社区活动室", note: "她上次说想听人唱" },
  { day: "周四", time: "15:00", name: "棋桌", place: "3 号楼凉亭", note: "老周他们都在" },
  { day: "周六", time: "8:00", name: "早市", place: "西门菜市场", note: "有折耳根" }
];
