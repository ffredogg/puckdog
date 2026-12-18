// Récupère les matchs (TheSportsDB) et l'actu (flux RSS) et écrit data/data.json.
// Lancé par GitHub Actions toutes les 15 minutes environ.
import { writeFileSync, readFileSync, existsSync } from "node:fs";

const API = "https://www.thesportsdb.com/api/v1/json/123/";
const LEAGUE = "4934"; // Swiss National League
const TEAMS = { // id TheSportsDB -> code court
  "141408": "AJO", "140972": "AMB", "140968": "SCB", "141130": "BIE", "140974": "HCD", "140976": "FRI",
  "140977": "GSHC", "142471": "KLO", "141409": "LHC", "140973": "LUG", "140969": "SCL",
};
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

async function json(path) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(API + path, { headers: UA });
    if (r.status === 429) { await sleep(30000); continue; }
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${path}`);
    return r.json();
  }
  throw new Error("rate limited: " + path);
}
const num = v => (v === null || v === undefined || v === "" ? null : +v);
const stamp = e => { const s = e.strTimestamp || (e.dateEvent ? `${e.dateEvent}T${e.strTime || "00:00:00"}` : ""); return Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s + "Z"); };
const game = e => ({ id: String(e.idEvent), home: e.strHomeTeam, away: e.strAwayTeam, homeId: e.idHomeTeam, awayId: e.idAwayTeam,
  hs: num(e.intHomeScore), as: num(e.intAwayScore), at: stamp(e), status: e.strStatus || "", venue: e.strVenue || "" });
const ymd = d => d.toISOString().slice(0, 10);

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
const out = { updated: Date.now(), teams: TEAMS, games: [], next: {}, last: {}, news: [], errors: [] };

// Matchs de la ligue : avant-hier à après-demain.
const days = [-3, -2, -1, 0, 1, 2].map(d => ymd(new Date(Date.now() + d * 864e5)));
const seen = new Map();
for (const d of days) {
  try { for (const e of (await json(`eventsday.php?d=${d}&l=${LEAGUE}`)).events || []) seen.set(String(e.idEvent), game(e)); }
  catch (err) { out.errors.push(String(err.message)); }
  await sleep(2500);
}
// Prochain et dernier match de chaque équipe.
for (const id of Object.keys(TEAMS)) {
  try {
    const n = ((await json(`eventsnext.php?id=${id}`)).events || []).map(game).sort((a, b) => a.at - b.at)[0];
    await sleep(2500);
    const l = ((await json(`eventslast.php?id=${id}`)).results || []).map(game).sort((a, b) => b.at - a.at)[0];
    await sleep(2500);
    if (n) { out.next[id] = n.id; seen.set(n.id, seen.get(n.id) || n); }
    if (l) { out.last[id] = l.id; seen.set(l.id, seen.get(l.id) || l); }
  } catch (err) { out.errors.push(String(err.message)); }
}
out.games = [...seen.values()].filter(g => !isNaN(g.at)).sort((a, b) => a.at - b.at);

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
    rank: t.rank, name: t.name, short: t.shortName, gp: t.gp, w: t.gw, l: t.gl, pts: t.po, gf: t.g, ga: t.ga, streak: Array.isArray(t.streak) ? t.streak.slice(-10) : [] }));
  out.tableAt = Date.now();
} catch (err) { out.errors.push(String(err.message)); out.table = old.table || []; out.tableAt = old.tableAt || null; }
// Même article repris par plusieurs journaux (TdG et 24 heures) : on n'en garde qu'un.
{ const seenT = new Set(); out.news = out.news.filter(n => { const k = n.title.toLowerCase().replace(/\W+/g, ""); if (seenT.has(k)) return false; seenT.add(k); return true; }); }
out.news.sort((a, b) => b.at - a.at);
out.news = out.news.slice(0, 100);

// Traduction en français des titres dans une autre langue (API gratuite MyMemory, ~5000 caractères/jour).
// Les traductions déjà faites sont reprises de l'ancien fichier, pour ne traduire que les nouveaux titres.
const prev = new Map((old.news || []).map(n => [n.url, n]));
let budget = 3000; // caractères au plus par passage
async function tr(text, lang) {
  if (!text || text.length > budget) return null;
  const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${lang}|fr`, { headers: UA });
  const j = await r.json();
  const t = j?.responseData?.translatedText;
  if (r.ok && j.responseStatus == 200 && t && !/MYMEMORY WARNING|QUERY LENGTH/i.test(t)) { budget -= text.length; await sleep(1000); return decode(t); }
  throw new Error(j?.responseDetails || "HTTP " + r.status);
}
// D'abord les titres, puis les résumés (les plus récents en premier).
try {
  for (const field of [["title", "fr"], ["summary", "frSum"]]) {
    const [src, dst] = field;
    for (const n of out.news) {
      if (n.lang === "fr" || !n[src]) continue;
      const p = prev.get(n.url);
      if (p && p[dst]) { n[dst] = p[dst]; continue; }
      const t = await tr(n[src], n.lang);
      if (t) n[dst] = t;
    }
  }
} catch (err) { out.errors.push("traduction: " + err.message); }

// En cas de panne d'une source, garder les anciennes données.
if (!out.games.length && old.games) out.games = old.games, out.next = old.next || {}, out.last = old.last || {};
if (!out.news.length && old.news) out.news = old.news;

out.updated = Date.now(); // heure de fin de la récupération
writeFileSync("data/data.json", JSON.stringify(out));
console.log(`games=${out.games.length} news=${out.news.length} errors=${out.errors.length}`, out.errors);
