# Keystone universel (v1.0)

Version de Keystone utilisable par n'importe quel utilisateur. L'app personnelle reste à la racine du dépôt, inchangée.

- `index.html` : l'application, un seul fichier (généré, ne pas modifier à la main).
- `src/` : sources. `engine.js` (moteur de calcul, sans interface), `ui.js` (interface), `style.css`, `shell.html`.
- Reconstruire : `python3 src/build.py index.html` depuis ce dossier.
- Tester le moteur : `node src/test.js`.
