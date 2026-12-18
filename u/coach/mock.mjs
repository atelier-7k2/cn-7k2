import http from "node:http";
http.createServer((q, s) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
  const j = b ? JSON.parse(b) : {}; console.error("MOCK", q.method, q.url, q.headers["anthropic-beta"], Object.keys(q.headers).join(","), q.headers["x-api-key"], JSON.stringify({ model: j.model, fallbacks: j.fallbacks, oc: j.output_config, n: (j.messages || []).length }));
  s.writeHead(200, { "content-type": "application/json" });
  s.end(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: j.model, stop_reason: "end_turn", stop_sequence: null, content: [{ type: "text", text: "Dîner allégé ce soir : patate douce 150 g." }], usage: { input_tokens: 10, output_tokens: 10 } })); }); }).listen(8799);
