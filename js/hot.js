/* 拾光伴 · 知乎热榜（快照）
 *
 * 数据来自 zhihu-cli hot（2026-12-05 12:10 拉取，接口额度有限，按快照使用）。
 * 线上生产应改为服务端定时刷新 + 缓存，前端只读缓存，不直接调开放接口。
 *
 * 关键设计：热榜不能原样推给老人。
 * 事故、伤亡、诈骗、裁员这类内容先过滤，只留能聊得起来的。
 */

const HOT_SNAPSHOT = {
  source: "知乎热榜",
  fetchedAt: "2026-12-05 12:10",
  items: [
    {
      tag: "科技",
      title: "特斯拉 FSD 辅助驾驶面向中国大陆开放，售价 6.4 万",
      summary: "特斯拉中国官网调整了辅助驾驶产品，保留 6.4 万元的套件。",
      url: "https://www.zhihu.com/question/2112255927386764967"
    },
    {
      tag: "教育",
      title: "如何评价“全面实行中小学生每天一节体育课”",
      summary: "孩子们每天多一节体育课，家长和老师都在讨论。",
      url: "https://www.zhihu.com/question/2111751735890928919"
    },
    {
      tag: "趣闻",
      title: "中国光学工程学会用「修仙」讲物理，火了之后又叫停",
      summary: "把物理讲成修仙小说，年轻人爱看，学会却把项目停了。",
      url: "https://www.zhihu.com/question/2112144233972999685"
    },
    {
      tag: "趣闻",
      title: "《西游记》里大海是水，龙宫为什么是干的？",
      summary: "有人认真讨论：龙宫里要是没水，进出的人衣服怎么晾干。",
      url: "https://www.zhihu.com/question/1924912454988731256"
    },
    {
      tag: "文化",
      title: "怎么评价电影《欢迎来龙餐馆》",
      summary: "一部讲小人物和一顿饭的电影，评价两极。",
      url: "https://www.zhihu.com/question/2077584225365239416"
    },
    {
      tag: "科技",
      title: "DeepSeek 明确高危领域模型可能停止开源",
      summary: "开源模型划了一条新门槛，行业里讨论很多。",
      url: "https://www.zhihu.com/question/2112152076054688842"
    }
  ]
};

/* 不适合对老人讲的内容：先过滤，再挑 */
const HOT_BLOCK = /(死亡|遇难|身亡|事故|火灾|车祸|坠|杀|凶|诈骗|被捕|判刑|癌|重病|猝死|裁员|失业|暴跌|冲突|战争|自杀|遗体)/;

const Hot = (() => {
  function usable() {
    return HOT_SNAPSHOT.items.filter(
      (t) => !HOT_BLOCK.test(t.title + t.summary)
    );
  }

  /** 按记忆里的兴趣挑一条；没有偏好就随机 */
  function pick(interests = []) {
    const pool = usable();
    if (!pool.length) return null;
    const text = interests.join(" ");
    const prefer = pool.filter((t) => {
      if (/戏|电影|电视|演员/.test(text) && t.tag === "文化") return true;
      if (/孩子|孙|学生|学校/.test(text) && t.tag === "教育") return true;
      if (/开车|司机|汽车|电动车|公交|地铁/.test(text) && t.tag === "科技") return true;
      return false;
    });
    // 默认只挑“聊得起来”的：趣闻、文化、教育；科技类除非她本来就关心
    const friendly = pool.filter(
      (t) => t.tag !== "科技" || /开车|司机|手机|电脑|新科技/.test(text)
    );
    const list = prefer.length ? prefer : friendly.length ? friendly : pool;
    return list[Math.floor(Math.random() * list.length)];
  }

  /** 把一条热榜说成一句人话 */
  function line(topic) {
    if (!topic) return "今天没什么特别的事，咱说点别的？";
    const t = topic.title.replace(/如何评价|怎么评价|意味着什么|，.*$/, "").trim();
    const byTag = {
      趣闻: `奶奶，今天有个好玩的：${t}。您说是不是挺逗？`,
      文化: `奶奶，最近有部电影叫${(t.match(/《[^》]{1,12}》/) || ["《" + t + "》"])[0]}，好多人聊。您爱看这种不？`,
      教育: `奶奶，今天好多人聊孩子上学的事：${t}。您那会儿上学什么样？`,
      科技: `奶奶，今天有件新鲜事：${t}。我听着也觉得稀奇。`,
      生活: `奶奶，今天大家在说：${t}。`
    };
    return byTag[topic.tag] || `奶奶，今天大家在聊：${t}。`;
  }

  return { usable, pick, line, snapshot: HOT_SNAPSHOT };
})();
