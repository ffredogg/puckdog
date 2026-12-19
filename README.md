# PuckDog

App web installable sur iPhone : actu, scores et calendrier du hockey suisse (National League), avec ton équipe en avant.
Adresse : https://puckdog.fredog.ch

- `index.html`, `style.css`, `app.js` : l'app
- `data/data.json` : les données, mises à jour toutes les 15 minutes environ par GitHub Actions (`.github/workflows/update.yml` lance `scripts/fetch.mjs`)
- Sources : TheSportsDB (matchs, version gratuite), Swisshabs et SRF (actu)
- `CNAME` : le sous-domaine utilisé par GitHub Pages

## L'installer sur l'iPhone
Ouvre https://puckdog.fredog.ch dans Safari, touche Partager, puis « Sur l'écran d'accueil ».

## Alertes de but

Le dossier `notifs/` contient un petit service Cloudflare Workers (offre gratuite) qui regarde les matchs en cours
chaque minute et envoie une notification (Web Push) à chaque but. Il est déployé par `.github/workflows/notifs.yml`
avec le secret `CLOUDFLARE_API_TOKEN`. L'app l'utilise depuis l'onglet « Mon équipe ».
