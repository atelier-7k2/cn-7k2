import { DurableObject } from "cloudflare:workers";
import { makeHandler } from "./core.js";

/* Compteurs du jour (par utilisateur, par adresse, global) : un objet durable, sans ressource à créer à la main. */
export class Counter extends DurableObject {
  async get(key) { return (await this.ctx.storage.get(key)) ?? null; }
  async put(key, value) {
    await this.ctx.storage.put(key, value);
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + 3 * 86400000);
  }
  async alarm() { await this.ctx.storage.deleteAll(); }   // purge tous les 3 jours : les clés portent la date
}

const handle = makeHandler();
export default {
  fetch(request, env) {
    const store = env.COUNTER ? env.COUNTER.get(env.COUNTER.idFromName("global")) : null;
    return handle(request, store ? { ...env, KV: { get: (k) => store.get(k), put: (k, v) => store.put(k, v) } } : env);
  },
};
