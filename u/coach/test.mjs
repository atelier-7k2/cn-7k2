import assert from "node:assert";
import Anthropic from "@anthropic-ai/sdk";
import { makeHandler, validate, SYSTEM, LIMITS } from "./src/core.js";
const kv = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, m }; };
let last = null, mode = "ok";
const fake = () => ({ beta: { messages: { create: async (p) => { last = p;
  if (mode === "429") throw new Anthropic.RateLimitError(429, {}, "rl", new Headers());
  if (mode === "401") throw new Anthropic.AuthenticationError(401, {}, "auth", new Headers());
  if (mode === "net") throw new Anthropic.APIConnectionError({ message: "x" });
  if (mode === "refusal") return { stop_reason: "refusal", content: [] };
  if (mode === "empty") return { stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }] };
  return { stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: "Dîner allégé ce soir." }] }; } } } });
const h = makeHandler(fake);
const O = "https://atelier-7k2.github.io";
const req = (body, o = {}) => new Request("https://x.workers.dev" + (o.path || "/coach"), { method: o.method || "POST", headers: { "content-type": "application/json", origin: o.origin ?? O, "cf-connecting-ip": o.ip || "1.1.1.1" }, body: o.method === "GET" || o.method === "OPTIONS" ? undefined : (typeof body === "string" ? body : JSON.stringify(body)) });
const ok = { uid: "abcd1234-ef", message: "J'ai mangé un bo bun ce midi, ça change mon dîner ?", context: "Cible 2310 kcal", history: [] };
let env = { ANTHROPIC_API_KEY: "k", KV: kv() }, r, j;

r = await h(req(null, { method: "OPTIONS" }), env); assert.equal(r.status, 204); assert.equal(r.headers.get("access-control-allow-origin"), O);
r = await h(req(null, { method: "GET", path: "/health" }), env); j = await r.json(); assert.deepEqual([j.ok, j.key, j.limits], [true, true, true]);
r = await h(req(ok), env); j = await r.json(); assert.equal(r.status, 200); assert.equal(j.reply, "Dîner allégé ce soir."); assert.equal(j.left, 9);
assert.equal(last.model, "claude-sonnet-5-5"); assert.equal(last.system[0].text, SYSTEM); assert.ok(last.messages.at(-1).content.includes("<plan>\nCible 2310 kcal\n</plan>")); assert.ok(!JSON.stringify(last).includes("abcd1234"));
r = await h(req(ok, { origin: "https://evil.example" }), env); assert.equal(r.status, 403);
r = await h(req("{oops"), env); assert.equal(r.status, 400);
for (const bad of [{ ...ok, uid: "x" }, { ...ok, message: " " }, { ...ok, message: "a".repeat(601) }, { ...ok, context: "a".repeat(7001) }, { ...ok, history: [{ role: "assistant", content: "a" }] }, { ...ok, history: [{ role: "user", content: "a" }] }, { ...ok, history: [{ role: "system", content: "a" }, { role: "assistant", content: "b" }] }]) { r = await h(req(bad), env); assert.equal(r.status, 400, JSON.stringify(bad).slice(0, 60)); }
assert.equal(validate({ ...ok, history: [{ role: "user", content: "a" }, { role: "assistant", content: "b" }] }), null);
// limite par utilisateur : 10 par jour
env = { ANTHROPIC_API_KEY: "k", KV: kv() };
for (let i = 0; i < 10; i++) { r = await h(req(ok), env); assert.equal(r.status, 200); }
r = await h(req(ok), env); j = await r.json(); assert.equal(r.status, 429); assert.equal(j.error, "limit");
r = await h(req({ ...ok, uid: "other-user-01" }), env); assert.equal(r.status, 200);
// plafond mensuel : 100 par mois, compté côté service, indépendant du jour
env = { ANTHROPIC_API_KEY: "k", KV: kv(), MONTHLY_LIMIT: "3", DAILY_LIMIT: "50" };
r = await h(req(ok), env); j = await r.json(); assert.equal(j.monthLeft, 2); assert.equal(j.left, 49);
await h(req(ok), env); r = await h(req(ok), env); j = await r.json(); assert.equal(j.monthLeft, 0); assert.equal(r.status, 200);
r = await h(req(ok), env); j = await r.json(); assert.equal(r.status, 429); assert.equal(j.error, "month"); assert.equal(j.monthLeft, 0);
r = await h(req({ ...ok, uid: "other-user-01" }), env); assert.equal(r.status, 200);
// un message refusé par la limite du jour ne consomme pas le mois
env = { ANTHROPIC_API_KEY: "k", KV: kv(), DAILY_LIMIT: "1" };
await h(req(ok), env); r = await h(req(ok), env); j = await r.json(); assert.equal(j.error, "limit"); assert.equal(j.monthLeft, 99);
assert.equal(LIMITS.perMonth, 100);
// limite par adresse IP
env = { ANTHROPIC_API_KEY: "k", KV: kv() };
for (let i = 0; i < LIMITS.perIp; i++) { r = await h(req({ ...ok, uid: "user-" + String(i).padStart(6, "0") }), env); assert.equal(r.status, 200); }
r = await h(req({ ...ok, uid: "user-zzzzzz" }), env); assert.equal(r.status, 429);
// plafond global
env = { ANTHROPIC_API_KEY: "k", KV: kv(), GLOBAL_LIMIT: "2" };
await h(req(ok, { ip: "2.2.2.1" }), env); await h(req(ok, { ip: "2.2.2.2" }), env); r = await h(req(ok, { ip: "2.2.2.3" }), env); j = await r.json(); assert.equal(j.error, "busy");
// sans KV : pas de limite, left = null ; sans clé : 503
r = await h(req(ok), { ANTHROPIC_API_KEY: "k" }); j = await r.json(); assert.equal(j.left, null);
r = await h(req(ok), {}); assert.equal(r.status, 503);
env = { ANTHROPIC_API_KEY: "k" };
for (const [m, st, er] of [["429", 503, "busy"], ["401", 503, "config"], ["net", 502, "network"], ["empty", 502, "empty"]]) { mode = m; r = await h(req(ok), env); j = await r.json(); assert.equal(r.status, st, m); assert.equal(j.error, er, m); }
mode = "refusal"; r = await h(req(ok), env); j = await r.json(); assert.equal(r.status, 200); assert.ok(j.reply.includes("médecin"));
console.log("coach service : tous les tests passent");
