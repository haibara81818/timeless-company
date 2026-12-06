/* 拾光伴 · 实时天气
 * 数据源：Open-Meteo（免费、无需 Key、支持 CORS）
 * 定位：默认深圳，失败则退回“多云 18°C”。
 */

const Weather = (() => {
  const KEY = "shiguangban.weather.v1";
  const TTL = 30 * 60 * 1000;
  const LAT = 22.5431;
  const LON = 114.0579;

  const CODE = {
    0: "晴", 1: "多云", 2: "多云", 3: "阴",
    45: "雾", 48: "雾",
    51: "小雨", 53: "小雨", 55: "小雨",
    61: "小雨", 63: "中雨", 65: "大雨",
    71: "小雪", 73: "中雪", 75: "大雪",
    80: "阵雨", 81: "阵雨", 82: "暴雨",
    95: "雷阵雨", 96: "雷阵雨", 99: "雷阵雨"
  };

  function cached() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!raw || Date.now() - raw.at > TTL) return null;
      return raw;
    } catch {
      return null;
    }
  }

  async function load() {
    const hit = cached();
    if (hit) return hit;

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
      `&current=temperature_2m,relative_humidity_2m,weather_code&timezone=Asia%2FShanghai`;

    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const c = data.current || {};
      const out = {
        at: Date.now(),
        temp: Math.round(c.temperature_2m),
        humidity: Math.round(c.relative_humidity_2m),
        text: CODE[c.weather_code] || "多云"
      };
      try { localStorage.setItem(KEY, JSON.stringify(out)); } catch {}
      return out;
    } catch {
      const fallback = { at: Date.now(), temp: 18, humidity: 72, text: "多云" };
      return fallback;
    }
  }

  function format(w) {
    return `${w.text} ${w.temp}°C · 湿度 ${w.humidity}%`;
  }

  return { load, format };
})();
