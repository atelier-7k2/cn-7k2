# Keystone · service du coach

Petit service (Cloudflare Worker) placé entre l'application et le modèle. Il garde la clé d'API côté serveur, limite l'usage et fixe le cadre des réponses.

- `src/core.js` : cadre du coach, validation, limites (10 messages par jour et 100 par mois par appareil, 40 par adresse IP, 800 au total), gestion des erreurs.
- `src/worker.js` : point d'entrée Cloudflare et compteur (Durable Object, rien à créer à la main).
- `wrangler.toml` : configuration. `ALLOWED_ORIGIN` = seule origine autorisée à appeler le service.
- `test.mjs` : tests sans clé (`npm test`).

## Mise en service

1. Déployer : `npm install` puis `npx wrangler deploy` (ou import du dépôt dans Cloudflare, dossier racine `u/coach`).
2. Ajouter le secret `ANTHROPIC_API_KEY` dans les réglages du Worker (ou `npx wrangler secret put ANTHROPIC_API_KEY`). La clé ne va nulle part ailleurs : ni dans ce dépôt, ni dans la page.
3. Vérifier `https://<worker>.workers.dev/health` : `key` et `limits` doivent valoir `true`.
4. Ouvrir l'application avec `?coach=https://<worker>.workers.dev` pour l'activer sur son appareil.
