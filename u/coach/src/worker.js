import { DurableObject } from "cloudflare:workers";
import { makeHandler } from "./core.js";

/* Compteurs du jour (par utilisateur, par adresse, global) : un objet durable, sans ressource à créer à la main. */
export class Counter extends DurableObject {
  async get(key) { return (await this.ctx.storage.get(key)) ?? null; }
  async put(key, value) {
    await this.ctx.storage.put(key, value);
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + 86400000);
  }
  // Ménage quotidien : compteurs du jour de plus de 2 jours, compteurs mensuels des mois passés.
  async alarm() {
    const now = new Date(), month = now.toISOString().slice(0, 7), cut = new Date(now - 2 * 86400000).toISOString().slice(0, 10);
    const old = [];
    for (const p of ["g:", "i:", "u:", "m:"]) {
      const keys = await this.ctx.storage.list({ prefix: p });
      for (const k of keys.keys()) { const stamp = k.slice(2, p === "m:" ? 9 : 12); if (stamp < (p === "m:" ? month : cut)) old.push(k); }
    }
    for (let i = 0; i < old.length; i += 100) await this.ctx.storage.delete(old.slice(i, i + 100));
    await this.ctx.storage.setAlarm(Date.now() + 86400000);
  }
}

const handle = makeHandler();
export default {
  fetch(request, env) {
    const store = env.COUNTER ? env.COUNTER.get(env.COUNTER.idFromName("global")) : null;
    return handle(request, store ? { ...env, KV: { get: (k) => store.get(k), put: (k, v) => store.put(k, v) } } : env);
  },
};
