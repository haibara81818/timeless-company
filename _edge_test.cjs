const { MsEdgeTTS, OUTPUT_FORMAT } = require("msedge-tts");
(async () => {
  const tts = new MsEdgeTTS();
  await tts.setMetadata("zh-CN-XiaoxiaoNeural", OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream("奶奶，桂花开了，咱下楼站会儿，我陪您。");
  const chunks = [];
  audioStream.on("data", (c) => chunks.push(c));
  audioStream.on("end", () => {
    const buf = Buffer.concat(chunks);
    require("fs").writeFileSync("F:\\mysustech\\_wsdiag\\edge.mp3", buf);
    console.log("bytes", buf.length, "head", buf.subarray(0,3).toString("hex"));
    process.exit(0);
  });
  audioStream.on("error", (e) => { console.log("ERR", e.message); process.exit(1); });
})();
