/* 拾光伴 · 大模型接入配置
 *
 * 优先级：
 *   1. URL 参数 ?api=...      例如 ?api=http://127.0.0.1:8787/chat
 *   2. 同源 /api/chat        （Netlify Function 部署后）
 *   3. 空                    （纯本地，直接走模板，不请求）
 */
(function () {
  const params = new URLSearchParams(location.search);
  const fromQuery = params.get("api");
  const isHttp = location.protocol === "http:" || location.protocol === "https:";

  window.LLM_CONFIG = {
    endpoint: fromQuery || (isHttp ? "/api/chat" : ""),
    timeout: 6000,
    enabled: params.get("llm") !== "0"
  };
})();
