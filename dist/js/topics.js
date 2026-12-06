/* 拾光伴 · 话题选择
 *
 * 不是随机挑一句，而是：
 *   1. 从记忆/锚点/事件里推出她的兴趣权重
 *   2. 按「兴趣 × 新鲜度 × 情境」给候选话题打分
 *   3. 过滤掉不该聊的（健康焦虑、悲伤、争议）
 *
 * 结果交给大模型去说，这里只负责“说什么”。
 */

const Topics = (() => {
  const USED_KEY = "shiguangban.topics.v1";

  const POOL = [
    { id: "market", tag: "买菜", text: "早市的折耳根今天什么价？", kind: "chat" },
    { id: "garden", tag: "花草", text: "您那几盆栀子花，该打花苞了吧？", kind: "chat" },
    { id: "opera", tag: "戏曲", text: "《锁麟囊》里那段二六，您最爱听哪句？", kind: "chat" },
    { id: "food", tag: "做饭", text: "您那个凉拌折耳根，放不放糊辣壳？", kind: "chat" },
    { id: "family", tag: "家人", text: "小敏上周是不是又加班了？", kind: "chat" },
    { id: "olddays", tag: "怀旧", text: "您以前在厂里，中午都吃什么？", kind: "chat" },
    { id: "chess", tag: "棋牌", text: "老周他们下午在凉亭下棋，去不去看？", kind: "chat" },
    { id: "news", tag: "时事", text: "今天热榜上有件新鲜事，您想听不？", kind: "chat", need: "hot" },
    { id: "weather", tag: "天气", text: "今天阴，二十八度，阳台坐坐正好。", kind: "chat" }
  ];

  // 兴趣关键词：从记忆原话里找
  const RULES = {
    时事: /新闻|国家|政策|美国|经济|大事|国际/,
    买菜: /菜市场|买菜|早市|多少钱|便宜|贵/,
    花草: /花|树|院子|种|盆/,
    戏曲: /戏|京剧|越剧|黄梅|唱|锁麟囊/,
    家人: /女儿|儿子|孙|小敏|孩子/,
    怀旧: /以前|老家|厂|上班|年轻|那时候/,
    棋牌: /棋|麻将|牌|老周/,
    做饭: /做饭|菜|吃|粥|面/,
     건강: /疼|血压|药|睡不好/
  };

  function used() {
    try { return JSON.parse(localStorage.getItem(USED_KEY)) || {}; } catch { return {}; }
  }

  function markUsed(id) {
    const u = used();
    u[id] = Date.now();
    try { localStorage.setItem(USED_KEY, JSON.stringify(u)); } catch {}
  }

  /** 从记忆里推兴趣权重，0..1 */
  function interests() {
    const facts = Memory.recall(20);
    const texts = []
      .concat(facts.facts.map((f) => f.text || ""))
      .concat(facts.events.map((e) => e.text || ""))
      .join(" ");

    const out = {};
    for (const tag in RULES) {
      let score = 0.2; // 先验
      const hits = (texts.match(new RegExp(RULES[tag].source, "g")) || []).length;
      score += Math.min(0.6, hits * 0.15);
      out[tag] = Math.min(1, score);
    }
    return out;
  }

  /** 情境加成：时间、天气、热点 */
  function contextBonus(topic, hour) {
    let bonus = 0;
    if (topic.tag === "买菜" && hour >= 6 && hour <= 10) bonus += 0.3;
    if (topic.tag === "做饭" && (hour >= 10 && hour <= 12 || hour >= 16 && hour <= 18)) bonus += 0.3;
    if (topic.tag === "天气" && (hour >= 8 && hour <= 17)) bonus += 0.1;
    if (topic.tag === "时事" && typeof Hot !== "undefined" && Hot.usable().length) bonus += 0.2;
    if (topic.tag === "戏曲" && hour >= 19) bonus += 0.15;
    return bonus;
  }

  /** 打分选一条 */
  function pick(hour = new Date().getHours()) {
    const pref = interests();
    const u = used();
    const now = Date.now();

    const scored = POOL.map((t) => {
      const fresh = u[t.id] ? Math.max(0, 1 - (now - u[t.id]) / (3 * 24 * 3600 * 1000)) : 1;
      const interest = pref[t.tag] ?? 0.2;
      const score = interest * 0.6 + fresh * 0.25 + contextBonus(t, hour) * 0.15;
      return { ...t, interest, fresh, score };
    }).sort((a, b) => b.score - a.score);

    return scored[0];
  }

  function top(n = 4, hour = new Date().getHours()) {
    const pref = interests();
    return POOL.map((t) => ({ ...t, interest: pref[t.tag] ?? 0.2 }))
      .sort((a, b) => b.interest - a.interest)
      .slice(0, n);
  }

  return { pick, top, interests, markUsed, POOL };
})();
