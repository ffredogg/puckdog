# PuckDog

App web installable sur iPhone : actu, scores et calendrier du hockey suisse (National League), avec ton équipe en avant.
Adresse : https://puckdog.fredog.ch

- `index.html`, `style.css`, `app.js` : l'app
- `data/data.json` : les données, mises à jour toutes les 15 minutes environ par GitHub Actions (`.github/workflows/update.yml` lance `scripts/fetch.mjs`)
- Sources : TheSportsDB (matchs, version gratuite), Swisshabs et SRF (actu)
- `CNAME` : le sous-domaine utilisé par GitHub Pages

## L'installer sur l'iPhone
Ouvre https://puckdog.fredog.ch dans Safari, touche Partager, puis « Sur l'écran d'accueil ».
