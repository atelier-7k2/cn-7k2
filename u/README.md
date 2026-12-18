# Keystone universel (v1.2)

Version de Keystone utilisable par n'importe quel utilisateur. L'app personnelle reste à la racine du dépôt, inchangée.

- `index.html` : l'application, un seul fichier (généré, ne pas modifier à la main).
- `src/` : sources. `engine.js` (moteur de calcul, sans interface), `ui.js` (interface), `style.css`, `shell.html`.
- Reconstruire : `python3 src/build.py index.html` depuis ce dossier.
- Tester le moteur : `node src/test.js`.

## Accès payant et avis (désactivés par défaut)

Dans `src/ui.js`, l'objet `CFG` : `payUrl` (lien de paiement), `price`, `trialDays`, `codes` (empreintes SHA-256 des codes d'accès, en majuscules), `feedbackUrl`. Tant que `payUrl` est vide, l'app est ouverte à tous.
Empreinte d'un code : `printf 'MON-CODE' | sha256sum`.
Limite : la vérification se fait dans le navigateur, donc contournable par quelqu'un de technique. Suffisant pour un test payant, pas pour une vraie mise sur le marché.
