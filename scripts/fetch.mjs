// Récupère les matchs et le classement (National League), l'actu (flux RSS) et écrit data/data.json.
// Lancé par GitHub Actions toutes les 10 minutes environ.
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";

// [source, langue, url, nombre max, filtre hockey ?] : les flux « sport » généraux sont filtrés sur le hockey.
const FEEDS = [
  ["Swisshabs", "fr", "https://www.swisshabs.ch/fr/rss", 30],
  ["RTS", "fr", "https://www.rts.ch/sport/hockey/?format=rss/news", 20],
  ["Blick", "fr", "https://www.blick.ch/fr/sport/hockey/rss.xml", 15],
  ["Le Temps", "fr", "https://www.letemps.ch/sport.rss", 10, true],
  ["Tribune de Genève", "fr", "https://partner-feeds.publishing.tamedia.ch/rss/tdg/sports", 10, true],
  ["24 heures", "fr", "https://partner-feeds.publishing.tamedia.ch/rss/24heures/sports", 10, true],
  ["SRF", "de", "https://www.srf.ch/sport/bnf/rss/3418", 20],
  ["NZZ", "de", "https://www.nzz.ch/sport/eishockey.rss", 10],
  ["RSI", "it", "https://www.rsi.ch/sport/hockey/?f=rss", 12],
];
const HOCKEY = /hockey|eishockey|national league|swiss league|\bnhl\b|\blnh\b|iihf|mondial junior|\bzsc\b|gott[ée]ron|\bajoie\b|ambr[iì]|scl tigers|\blhc\b|\bgshc\b/i; // pas « Servette » ou « Lugano » seuls : ce sont aussi des clubs de foot
const UA = { "User-Agent": "puckdog/1.0 (+github pages)" };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const decode = x => String(x || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const tag = (item, name) => { const m = item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i")); return m ? decode(m[1]) : ""; };
const enclosure = item => (item.match(/<enclosure[^>]*url="([^"]+)"/i) || [])[1] || null;

async function feed([source, lang, url, max = 30, onlyHockey = false]) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${source}`);
  const xml = await r.text();
  return (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).slice(0, 60).map(it => ({
    title: tag(it, "title"), url: tag(it, "link"), at: Date.parse(tag(it, "pubDate")),
    summary: tag(it, "description").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 280), image: enclosure(it), source, lang,
  })).filter(n => n.title && /^https:\/\//.test(n.url) && !isNaN(n.at) && (!onlyHockey || HOCKEY.test(n.title + " " + n.summary))).slice(0, max);
}

const old = existsSync("data/data.json") ? JSON.parse(readFileSync("data/data.json", "utf8")) : {};
const out = { updated: Date.now(), teams: {}, games: [], next: {}, last: {}, news: [], errors: [] };

// Matchs : calendrier officiel de la National League (API publique, autorisée par son robots.txt).
const NL = "https://www.nationalleague.ch/api/";
async function nl(path) {
  const r = await fetch(NL + path + (path.includes("?") ? "&" : "?") + "lang=fr-CH", { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${path}`);
  return r.json();
}
const status = g => g.status === "finished" || g.status === "end" ? (g.isShootout ? "AP" : g.isOvertime ? "AOT" : "FT")
  : g.status === "beforeStartOfPlay" ? "NS" : "LIVE";
try {
  const teams = await nl("teams");
  for (const t of teams) out.teams[t.teamId] = t.shortName;
  const ids = new Set(Object.keys(out.teams));
  out.games = (await nl("games")).filter(g => !g.isExhibition && ids.has(g.homeTeamId) && ids.has(g.awayTeamId)).map(g => ({
    id: String(g.gameId), home: g.homeTeamName, away: g.awayTeamName, homeId: g.homeTeamId, awayId: g.awayTeamId,
    hs: g.status === "beforeStartOfPlay" ? null : g.homeTeamResult, as: g.status === "beforeStartOfPlay" ? null : g.awayTeamResult,
    at: Date.parse(g.date), status: status(g), venue: g.arena || "", min: g.showGameTime ? g.gameTime : null,
  })).filter(g => !isNaN(g.at)).sort((a, b) => a.at - b.at);
  for (const id of ids) {
    const mine = out.games.filter(g => g.homeId === id || g.awayId === id);
    const n = mine.find(g => g.status === "NS" || g.status === "LIVE"), l = mine.filter(g => /FT|AOT|AP/.test(g.status)).pop();
    if (n) out.next[id] = n.id;
    if (l) out.last[id] = l.id;
  }
} catch (err) { out.errors.push(String(err.message)); }

// Fiche détaillée des matchs récents et en cours : data/games/<id>.json (une fois finie, elle ne change plus).
mkdirSync("data/games", { recursive: true });
const clock = s => { s = String(+s || 0).padStart(3, "0"); return `${+s.slice(0, -2)}:${s.slice(-2)}`; }; // l'API donne « 2630 » pour 26:30
// Statistiques d'équipe utiles au résumé (tirs, supériorité, mises au jeu, tirs bloqués, pénalités).
const ST = ["g", "ga", "sa", "sog", "sogPercentage", "shm", "shp", "bks", "ppo", "ppg", "ppt", "ppPercentage", "pks", "pkga", "pkPercentage", "fow", "fol", "foPercentage", "pim"];
const st = t => t ? Object.fromEntries(ST.filter(k => t[k] != null).map(k => [k, typeof t[k] === "number" ? Math.round(t[k] * 10) / 10 : t[k]])) : null;
const nm = (f, l) => [f, l].filter(Boolean).join(" ");
for (const g of out.games.filter(g => g.status === "LIVE" || (g.status !== "NS" && Date.now() - g.at < 4 * 864e5))) {
  const file = `data/games/${g.id}.json`;
  if (existsSync(file)) { const f = JSON.parse(readFileSync(file, "utf8")); if (f.final && f.stats) continue; } // refaite si elle n'a pas encore les statistiques
  try {
    const d = await nl("games/" + g.id), r = d.result || {}, o = d.overview || {};
    const all = (d.actions || []).flatMap(p => p.actions || []);
    const per = p => p.overtime ? "Prol." : `${p.third}`;
    writeFileSync(file, JSON.stringify({
      id: g.id, final: g.status !== "LIVE", at: g.at,
      periods: [["1er", r.homeTeamFirstResult, r.awayTeamFirstResult], ["2e", r.homeTeamSecondResult, r.awayTeamSecondResult], ["3e", r.homeTeamThirdResult, r.awayTeamThirdResult],
        ...(o.isOvertime ? [["Prol.", r.homeTeamOvertimeResult, r.awayTeamOvertimeResult]] : []), ...(o.isShootout ? [["TAB", r.homeTeamShootoutResult, r.awayTeamShootoutResult]] : [])],
      goals: all.filter(a => a.action === "goal").map(a => ({ p: per(a), t: clock(a.time), home: !!a.homeTeam, who: nm(a.playerFirstName, a.playerLastName),
        assists: [nm(a.assist1FirstName, a.assist1LastName), nm(a.assist2FirstName, a.assist2LastName)].filter(Boolean), score: `${a.homeTeamResult}–${a.awayTeamResult}`,
        sit: a.goalSituation && a.goalSituation !== "normal" ? a.goalSituation : "" })),
      penalties: all.filter(a => a.action === "foul").map(a => ({ p: per(a), t: clock(a.time), home: !!a.homeTeam, who: nm(a.playerFirstName, a.playerLastName), min: a.foulMinutes })),
      shootout: (d.penalties || []).map(s => ({ home: !!s.homeTeam, who: nm(s.playerFirstName, s.playerLastName), goal: !!s.goal })),
      shots: { home: [d.teamStatsHome?.sog1, d.teamStatsHome?.sog2, d.teamStatsHome?.sog3, o.isOvertime ? d.teamStatsHome?.sogOt : null].filter(v => v != null),
               away: [d.teamStatsAway?.sog1, d.teamStatsAway?.sog2, d.teamStatsAway?.sog3, o.isOvertime ? d.teamStatsAway?.sogOt : null].filter(v => v != null) },
      stats: { home: st(d.teamStatsHome), away: st(d.teamStatsAway) },
      arena: o.arena || "", spectators: +o.spectators || null, referees: o.referees || [], coaches: [o.homeTeamCoach, o.awayTeamCoach],
    }));
    await sleep(300);
  } catch (err) { out.errors.push("fiche " + g.id + ": " + err.message); }
}

for (const f of FEEDS) {
  try { out.news.push(...await feed(f)); } catch (err) { out.errors.push(String(err.message)); }
}
// News officielles de la National League (API publique du site, autorisée par son robots.txt).
try {
  const r = await fetch("https://www.nationalleague.ch/api/content/news?take=20&lang=fr-CH", { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status} for National League`);
  for (const n of await r.json()) {
    const at = Date.parse(n.date);
    if (n.title && n.url && !isNaN(at)) out.news.push({ title: decode(n.title), url: "https://www.nationalleague.ch/news/" + encodeURIComponent(n.url),
      at, summary: "", image: /^https:\/\//.test(n.imageUrl || "") ? n.imageUrl : null, source: "National League", lang: "fr" });
  }
} catch (err) { out.errors.push(String(err.message)); }
// Classement officiel de la National League.
try {
  const r = await fetch("https://www.nationalleague.ch/api/teams?lang=fr-CH", { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status} for classement`);
  out.table = (await r.json()).filter(t => t.name && t.rank).sort((a, b) => a.rank - b.rank).map(t => ({
    rank: t.rank, id: t.teamId, name: t.name, short: t.shortName, gp: t.gp, w: t.gw, l: t.gl, pts: t.po, gf: t.g, ga: t.ga, streak: Array.isArray(t.streak) ? t.streak.slice(-10) : [] }));
  out.tableAt = Date.now();
} catch (err) { out.errors.push(String(err.message)); out.table = old.table || []; out.tableAt = old.tableAt || null; }
// Même article repris par plusieurs journaux (TdG et 24 heures) : on n'en garde qu'un.
{ const seenT = new Set(); out.news = out.news.filter(n => { const k = n.title.toLowerCase().replace(/\W+/g, ""); if (seenT.has(k)) return false; seenT.add(k); return true; }); }
out.news.sort((a, b) => b.at - a.at);
out.news = out.news.slice(0, 100);

// Traduction en français des titres et résumés dans une autre langue (API gratuite MyMemory, quota par jour).
// Les traductions sont gardées dans data/translations.json : si le quota est épuisé, les news déjà traduites le restent.
const CACHE_FILE = "data/translations.json";
const cache = existsSync(CACHE_FILE) ? JSON.parse(readFileSync(CACHE_FILE, "utf8")) : {};
for (const n of old.news || []) if (n.fr || n.frSum) cache[n.url] = { fr: n.fr || cache[n.url]?.fr, frSum: n.frSum || cache[n.url]?.frSum, at: n.at };
let budget = 3000; // caractères au plus par passage
async function tr(text, lang) {
  if (!text || text.length > budget) return null;
  const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${lang}|fr`, { headers: UA });
  const j = await r.json();
  const t = j?.responseData?.translatedText;
  if (r.ok && j.responseStatus == 200 && t && !/MYMEMORY WARNING|QUERY LENGTH/i.test(t)) { budget -= text.length; await sleep(1000); return decode(t); }
  throw new Error(j?.responseDetails || t || "HTTP " + r.status);
}
// D'abord on reprend toutes les traductions déjà faites, ensuite on traduit les nouveaux titres, puis les nouveaux résumés.
const FIELDS = [["title", "fr"], ["summary", "frSum"]];
for (const n of out.news) { const c = cache[n.url]; if (n.lang !== "fr" && c) for (const [, dst] of FIELDS) if (c[dst]) n[dst] = c[dst]; }
try {
  for (const [src, dst] of FIELDS) for (const n of out.news) {
    if (n.lang === "fr" || !n[src] || n[dst]) continue;
    const t = await tr(n[src], n.lang);
    if (t) { n[dst] = t; (cache[n.url] ||= { at: n.at })[dst] = t; }
  }
} catch (err) { out.errors.push("traduction: " + err.message.slice(0, 120)); }
// On garde les 400 traductions les plus récentes.
writeFileSync(CACHE_FILE, JSON.stringify(Object.fromEntries(Object.entries(cache).sort((x, y) => (y[1].at || 0) - (x[1].at || 0)).slice(0, 400))));

// En cas de panne d'une source, garder les anciennes données.
if (!Object.keys(out.teams).length && old.teams) out.teams = old.teams;
if (!out.games.length && old.games) out.games = old.games, out.next = old.next || {}, out.last = old.last || {};
if (!out.news.length && old.news) out.news = old.news;

out.updated = Date.now(); // heure de fin de la récupération
writeFileSync("data/data.json", JSON.stringify(out));
console.log(`games=${out.games.length} news=${out.news.length} errors=${out.errors.length}`, out.errors);
// Petite liste des matchs d'hier à demain, lue chaque minute par le service d'alertes de but (dossier notifs/).
writeFileSync("data/live.json", JSON.stringify({ games: out.games.filter(g => Math.abs(g.at - Date.now()) < 36 * 36e5)
  .map(({ id, home, away, homeId, awayId, at, status }) => ({ id, home, away, homeId, awayId, at, status })),
  // et les dernières actus, pour les alertes « nouvelle actu »
  news: out.news.slice(0, 30).map(n => ({ url: n.url, title: n.fr || n.title, source: n.source, at: n.at })) }));
