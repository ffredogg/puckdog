{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const FINAL = /^(FT|AOT|AET|AP|PEN|AW|AWD)$/, WAIT = /^(NS|TBD|PST|CANC|)$/;
const EXTRA = { AOT: "ap. prol.", AET: "ap. prol.", AP: "tirs au but", PEN: "tirs au but", PST: "reporté", CANC: "annulé" };
const KEYWORDS = { // mots qui signalent une équipe dans un titre (id National League)
  "103140": /servette|gshc|genf|genève|geneve/i, "103138": /gottéron|gotteron|fribourg|freiburg/i, "103141": /lausanne|\blhc\b/i,
  "102126": /\bbern\b|\bberne\b|\bscb\b/i, "101151": /davos|\bhcd\b/i, "101150": /lugano/i, "101152": /ambr[iì]/i, "102128": /biel|bienne/i,
  "101149": /kloten/i, "103144": /ajoie/i, "102127": /tigers|langnau/i, "101139": /\bzsc\b|zurich|zürich/i, "101144": /\bzug\b|\bzoug\b|\bevz\b/i,
  "101060": /rapperswil|\bscrj\b|lakers/i,
};
// Anciens identifiants (TheSportsDB) -> National League, pour garder l'équipe choisie.
const OLD_IDS = { "140977": "103140", "140976": "103138", "141409": "103141", "140968": "102126", "140974": "101151", "140973": "101150",
  "140972": "101152", "141130": "102128", "142471": "101149", "141408": "103144", "140969": "102127" };
let data = { games: [], news: [], teams: {}, next: {}, last: {} }, filter = "all";
let team = (() => { try { const t = localStorage.getItem("team") || "103140"; return OLD_IDS[t] || t; } catch { return "103140"; } })();

const short = n => String(n || "?").replace(/^(HC|EHC|SC|EV)\s+/, "").replace(/\s+HC$/, "").replace(/^SCRJ Lakers$/, "Rapperswil");
const isFinal = g => FINAL.test(g.status);
const isLive = g => !isFinal(g) && !WAIT.test(g.status) && (g.hs !== null || Date.now() >= g.at);
const score = g => g.hs !== null && g.as !== null ? `${g.hs}–${g.as}` : "–";
const time = at => new Intl.DateTimeFormat("fr-CH", { hour: "2-digit", minute: "2-digit" }).format(at);
const dayDiff = at => { const d = x => { const t = new Date(x); return Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 864e5; }; return d(at) - d(Date.now()); };
const when = at => { const d = dayDiff(at); return d === 0 ? "Aujourd'hui" : d === 1 ? "Demain" : d === -1 ? "Hier" : new Intl.DateTimeFormat("fr-CH", { weekday: "short", day: "numeric", month: "short" }).format(at); };
const ago = at => { const m = Math.max(1, Math.round((Date.now() - at) / 6e4)); return m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : when(at); };
const names = () => { const m = {}; for (const g of data.games) { if (g.homeId) m[g.homeId] = g.home; if (g.awayId) m[g.awayId] = g.away; } return m; };
const LOGO = id => `https://www.nationalleague.ch/api/teams/${encodeURIComponent(id)}/logo`;
const NL_LOGO = "https://www.nationalleague.ch/media/sfvci2y5/sih_national_league_rgb.png";
const NHL = '<img class="lg th-dark" src="https://assets.nhle.com/logos/nhl/svg/NHL_light.svg" alt="NHL" loading="lazy" onerror="this.remove()"><img class="lg th-light" src="https://assets.nhle.com/logos/nhl/svg/NHL_dark.svg" alt="NHL" loading="lazy" onerror="this.remove()">';
const SUI = '<svg class="sui" viewBox="0 0 32 32" aria-label="Suisse"><rect width="32" height="32" rx="4" fill="#DA291C"/><path d="M13 6h6v7h7v6h-7v7h-6v-7H6v-6h7z" fill="#fff"/></svg>';
const logo = (id, cls = "") => id ? `<img class="lg ${cls}" src="${LOGO(id)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : "";
const mine = g => g.homeId === team || g.awayId === team;
const byId = id => data.games.find(g => g.id === id);

function game(g) {
  const l = isLive(g), f = isFinal(g);
  const s = l || f ? score(g) : time(g.at), sub = l ? "en cours" : f ? (EXTRA[g.status] || "final") : (EXTRA[g.status] || when(g.at));
  return `<div class="card game" data-game="${esc(g.id)}"><div class="t ${g.homeId === team ? "me" : ""}">${logo(g.homeId)}<span>${esc(short(g.home))}</span></div>
    <div class="s ${l ? "live" : ""}">${esc(s)}<small>${esc(sub)}</small></div>
    <div class="t r ${g.awayId === team ? "me" : ""}"><span>${esc(short(g.away))}</span>${logo(g.awayId)}</div></div>`;
}

function hero() {
  const nm = names()[team] || "Mon équipe", ours = data.games.filter(mine);
  // Si l'équipe n'a pas de prochain/dernier match dédié, on le déduit des matchs de la ligue.
  const nx = byId(data.next[team]) || ours.filter(g => !isFinal(g)).sort((a, b) => a.at - b.at)[0];
  const ls = byId(data.last[team]) || ours.filter(isFinal).sort((a, b) => b.at - a.at)[0];
  const now = nx && (isLive(nx) || Date.now() >= nx.at) ? nx : null, board = now || ls, up = nx && !now ? nx : null;
  const opp = g => short(g.homeId === team ? g.away : g.home);
  const res = g => { if (!g || !isFinal(g) || g.hs === null) return ""; const w = g.homeId === team ? g.hs > g.as : g.as > g.hs; return (w ? "Victoire" : "Défaite") + (EXTRA[g.status] ? " " + EXTRA[g.status] : ""); };
  $("hero").innerHTML = `<div class="board">
    <div class="tap" ${board ? `data-game="${esc(board.id)}"` : ""}><div class="lbl">${board && isLive(board) ? "En direct" : "Dernier match"} · ${esc(short(nm))}</div>
      <div class="score ${board && isLive(board) ? "live" : ""}">${board ? esc(score(board)) : "–"}</div>
      <div class="who">${board ? "vs " + esc(opp(board)) : "Pas encore de résultat"}</div>
      <div class="lbl">${esc(res(board))}</div></div>
    <div class="tap" ${up ? `data-game="${esc(up.id)}"` : ""}><div class="lbl">Prochain match</div>
      <div class="next">${up ? esc(opp(up)) : "Aucun prévu"}</div>
      <div class="lbl">${up ? `${esc(when(up.at))} · ${esc(time(up.at))} · ${up.homeId === team ? "à domicile" : "à l'extérieur"}` : ""}</div></div></div>`;
}

// Regroupe les news qui parlent du même sujet (mots en commun dans les titres, publiées à moins de 48 h d'écart).
const STOP = new Set("avec sans contre apres avant pour dans plus cette leur leurs elle elles sont etre fait face lors entre vers chez tout tous tres mais nous vous match matchs saison hockey glace national league swiss suisse premier premiere nouveau nouvelle deux trois soir jour annee depuis encore toujours selon aussi comme quand dont ainsi apres".split(" "));
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const toks = n => new Set(norm(n.fr || n.title).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !STOP.has(w)));
function clusters(list) {
  const T = list.map(toks), parent = list.map((_, i) => i), find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    if (Math.abs(list[i].at - list[j].at) > 48 * 36e5) continue;
    let c = 0; for (const w of T[i]) if (T[j].has(w)) c++;
    if (c >= 2 && c / Math.min(T[i].size, T[j].size) >= 0.5) parent[find(i)] = find(j);
  }
  const m = new Map(); list.forEach((n, i) => { const r = find(i); (m.get(r) || m.set(r, []).get(r)).push(n); });
  return [...m.values()].map(items => {
    items.sort((a, b) => b.at - a.at);
    const sum = n => n.frSum || (n.lang === "fr" ? n.summary : "");
    const rep = items.find(n => n.lang === "fr" && sum(n)) || items.find(sum) || items[0];
    return { items, rep, at: items[0].at, summary: compile(items, rep) };
  }).sort((a, b) => b.at - a.at);
}
// Résumé compilé : les phrases utiles de chaque source, sans répétition, en commençant par la source principale.
function compile(items, rep) {
  const sum = n => n.frSum || (n.lang === "fr" ? n.summary : "");
  const order = [rep, ...items.filter(n => n !== rep)];
  const kept = [], seen = [];
  for (const n of order) {
    const sents = String(sum(n) || "").replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý«"])/);
    for (let x of sents) {
      x = x.trim(); if (x.length < 25) continue;
      if (/…$|\.\.\.$/.test(x)) { if (kept.length) continue; x = x.replace(/\s*(…|\.\.\.)$/, "…"); }
      const t = new Set(norm(x).split(/[^a-z0-9]+/).filter(w => w.length >= 4));
      if (seen.some(o => { let c = 0; for (const w of t) if (o.has(w)) c++; return c / Math.max(1, Math.min(t.size, o.size)) > 0.6; })) continue;
      kept.push(x); seen.push(t);
      if (kept.length >= 4) break;
    }
    if (kept.length >= 4) break;
  }
  return kept.join(" ");
}
const LANG = { de: "allemand", it: "italien", en: "anglais" };
let openIds = new Set();
function badges(c) {
  const txt = c.items.map(n => n.title + " " + (n.fr || "") + " " + (n.summary || "")).join(" ");
  const ids = Object.keys(KEYWORDS).filter(id => KEYWORDS[id].test(txt)).slice(0, 3);
  if (ids.length) return ids.map(id => logo(id)).join("");
  if (/\bnhl\b|\blnh\b/i.test(txt)) return NHL;
  if (/iihf|mondial|championnat du monde|\bnati\b|équipe de suisse|weltmeister|\bu20\b|\bm20\b|spengler/i.test(txt)) return SUI;
  return `<img class="lg wide" src="${NL_LOGO}" alt="National League" loading="lazy" onerror="this.style.display='none'">`;
}
function news() {
  const re = KEYWORDS[team];
  const hit = c => c.items.some(n => filter === "all" || (filter === "team" ? re && re.test(n.title + " " + (n.fr || "")) : n.lang === filter));
  const list = clusters(data.news).filter(hit);
  $("news").innerHTML = list.length ? list.map(c => { const n = c.rep, key = esc(n.url), open = openIds.has(n.url), isMine = re && c.items.some(x => re.test(x.title + " " + (x.fr || "")));
    const srcs = [...new Set(c.items.map(x => x.source))];
    return `<article class="card news ${isMine ? "mine" : ""} ${open ? "open" : ""}" data-key="${key}">
      <button class="nh"><span class="lgs">${badges(c)}</span><span class="nt"><span class="src">${esc(srcs.slice(0, 3).join(", "))}${srcs.length > 3 ? " +" + (srcs.length - 3) : ""} · ${esc(ago(c.at))}${c.items.length > 1 ? ` · ${c.items.length} articles` : ""}</span>
        <h3>${esc(n.fr || n.title)}</h3></span><i class="chev">⌄</i></button>
      <div class="nb">${c.summary ? `<p class="sum">${esc(c.summary)}</p>` : ""}
        <p class="srcs">Sources :</p><ul class="sl">${c.items.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener"><b>${esc(x.source)}</b> · ${esc(x.fr || x.title)}${x.fr ? ` <span class="muted">(traduit de l'${LANG[x.lang] || x.lang})</span>` : ""} →</a></li>`).join("")}</ul></div></article>`; }).join("")
    : `<p class="empty">Rien pour l'instant.</p>`;
}
document.addEventListener("click", e => { const h = e.target.closest(".news .nh"); if (!h) return; const a = h.closest(".news"), k = a.dataset.key;
  a.classList.toggle("open"); const u = new DOMParser().parseFromString(k, "text/html").documentElement.textContent; a.classList.contains("open") ? openIds.add(u) : openIds.delete(u); });

// Bandeau fin : dernière journée jouée, matchs du jour, puis prochaine journée.
function ticker() {
  const fin = data.games.filter(g => isFinal(g) && dayDiff(g.at) < 0), lastDay = fin.length ? when(fin[fin.length - 1].at) : null;
  const nextUp = data.games.find(g => !isFinal(g) && dayDiff(g.at) > 0), nextDay = nextUp ? when(nextUp.at) : null;
  const pick = data.games.filter(g => dayDiff(g.at) === 0 || (lastDay && when(g.at) === lastDay && isFinal(g)) || (nextDay && when(g.at) === nextDay)).sort((a, b) => a.at - b.at);
  let day = "";
  $("ticker").innerHTML = pick.map(g => { const l = isLive(g), f = isFinal(g), d = when(g.at), lab = d !== day ? `<span class="td">${esc(d)}</span>` : ""; day = d;
    return `${lab}<button class="ti ${mine(g) ? "me" : ""}" data-game="${esc(g.id)}">${logo(g.homeId)}<b class="${l ? "live" : ""}">${l || f ? esc(score(g)) : esc(time(g.at))}</b>${logo(g.awayId)}</button>`; }).join("");
  const me = $("ticker").querySelector(".ti.me"); if (me && !ticker.done) { ticker.done = true; me.scrollIntoView({ inline: "center", block: "nearest" }); scrollTo(0, 0); }
}

function games() {
  const sortMine = l => [...l.filter(mine), ...l.filter(g => !mine(g))];
  // Regroupe par jour, avec la date en petit titre.
  const byDay = (l, newest) => { const m = new Map(); for (const g of l) { const k = when(g.at); (m.get(k) || m.set(k, []).get(k)).push(g); }
    return [...m].map(([k, gs]) => `<p class="day">${esc(k)}</p>` + sortMine(gs).map(game).join("")).join(""); };
  const today = data.games.filter(g => dayDiff(g.at) === 0).sort((a, b) => (isLive(b) - isLive(a)) || a.at - b.at);
  const done = data.games.filter(g => isFinal(g) && dayDiff(g.at) < 0).sort((a, b) => b.at - a.at);
  const days = [...new Set(done.map(g => when(g.at)))].slice(0, 3);
  const up = data.games.filter(g => !isFinal(g) && dayDiff(g.at) > 0 && dayDiff(g.at) <= 4).sort((a, b) => a.at - b.at);
  $("today").innerHTML = today.length ? sortMine(today).map(game).join("") : `<p class="empty">Pas de match aujourd'hui.</p>`;
  $("results").innerHTML = done.length ? byDay(done.filter(g => days.includes(when(g.at)))) : `<p class="empty">Pas de résultat récent.</p>`;
  $("upcoming").innerHTML = up.length ? byDay(up) : `<p class="empty">Pas de match prévu ces prochains jours.</p>`;
}

const STREAK = { W: ["w", "Victoire"], OW: ["w ot", "Victoire ap. prol. ou tirs au but"], SOW: ["w ot", "Victoire aux tirs au but"],
  L: ["l", "Défaite"], OL: ["l ot", "Défaite ap. prol. ou tirs au but"], SOL: ["l ot", "Défaite aux tirs au but"] };
const streak = a => (a || []).map(x => { const [c, t] = STREAK[x] || (/W/.test(x) ? ["w ot", "Victoire"] : ["l ot", "Défaite"]); return `<i class="${c}" title="${t}"></i>`; }).join("");

function table() {
  const t = data.table || [], re = KEYWORDS[team];
  $("table").innerHTML = t.length ? `<table class="tbl"><thead><tr><th>#</th><th class="l">Équipe</th><th>MJ</th><th>Diff.</th><th>Pts</th><th class="f">Forme</th></tr></thead><tbody>${t.map(r =>
    `<tr class="${r.id === team || (!r.id && re && re.test(r.name)) ? "me" : ""}"><td>${esc(r.rank)}</td><td class="l">${esc(r.name)}</td><td>${esc(r.gp)}</td><td>${r.gf - r.ga > 0 ? "+" : ""}${esc(r.gf - r.ga)}</td><td class="p">${esc(r.pts)}</td><td class="f">${streak(r.streak)}</td></tr>`).join("")}</tbody></table>`
    : `<p class="empty">Classement pas encore disponible.</p>`;
}

// Page de détail d'un match
const FINALS = { FT: "Terminé", AOT: "Terminé après prolongation", AP: "Terminé aux tirs au but" };
async function detail(id) {
  const g = byId(id); if (!g) return;
  show("match");
  const nmH = short(g.home), nmA = short(g.away), l = isLive(g), f = isFinal(g);
  const row = id => (data.table || []).find(r => r.id === id);
  const head = `<button class="back" id="back">← Retour</button>
    <div class="mhead"><div class="mt ${g.homeId === team ? "me" : ""}">${esc(nmH)}<small>domicile</small></div>
      <div class="ms ${l ? "live" : ""}">${l || f ? esc(score(g)) : esc(time(g.at))}<small>${l ? "En direct" + (g.min ? ` · ${esc(g.min)}e min` : "") : f ? esc(FINALS[g.status] || "Terminé") : esc(when(g.at))}</small></div>
      <div class="mt r ${g.awayId === team ? "me" : ""}">${esc(nmA)}<small>extérieur</small></div></div>
    <p class="muted center">${esc(new Intl.DateTimeFormat("fr-CH", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(g.at))}${g.venue ? " · " + esc(g.venue) : ""}</p>`;
  const h2h = data.games.filter(x => x.id !== g.id && isFinal(x) && ((x.homeId === g.homeId && x.awayId === g.awayId) || (x.homeId === g.awayId && x.awayId === g.homeId)));
  const form = r => r ? `<div class="tf">${esc(r.rank)}<sup>e</sup> · ${esc(r.pts)} pts<div class="f">${streak(r.streak)}</div></div>` : "";
  const preview = `<h2>Au classement</h2><div class="cmp"><div>${form(row(g.homeId))}</div><div class="r">${form(row(g.awayId))}</div></div>
    <h2>Cette saison entre eux</h2>${h2h.length ? h2h.map(game).join("") : `<p class="empty">Premier match de la saison entre ces deux équipes.</p>`}`;
  $("match").innerHTML = head + (f || l ? `<p class="empty">Chargement de la fiche…</p>` : preview) + link(g);
  $("back").onclick = () => history.back();
  if (!(f || l)) return;
  let d = null;
  try { const r = await fetch(`../data/games/${encodeURIComponent(id)}.json?t=${Date.now()}`, { cache: "no-store" }); if (r.ok) d = await r.json(); } catch {}
  if (location.hash !== "#match/" + id) return;
  const side = x => x ? nmH : nmA;
  const body = !d ? `<p class="empty">Fiche détaillée pas encore disponible.</p>` + preview : `
    <table class="tbl per"><thead><tr><th class="l"></th>${d.periods.map(p => `<th>${esc(p[0])}</th>`).join("")}<th>Total</th></tr></thead><tbody>
      <tr><td class="l">${esc(nmH)}</td>${d.periods.map(p => `<td>${esc(p[1] ?? 0)}</td>`).join("")}<td class="p">${esc(g.hs)}</td></tr>
      <tr><td class="l">${esc(nmA)}</td>${d.periods.map(p => `<td>${esc(p[2] ?? 0)}</td>`).join("")}<td class="p">${esc(g.as)}</td></tr></tbody></table>
    <h2>Buts</h2>${d.goals.length ? d.goals.map(x => `<div class="ev ${x.home ? "" : "away"}"><span class="tm">${esc(x.p === "Prol." ? "Prol." : x.p + "e")} · ${esc(x.t)}</span>
      <span class="who"><b>${esc(x.who)}</b>${x.assists.length ? ` <span class="muted">(${esc(x.assists.join(", "))})</span>` : ""}<small>${esc(side(x.home))}${x.sit ? " · " + esc(SIT[x.sit] || x.sit) : ""}</small></span><span class="sc">${esc(x.score)}</span></div>`).join("") : `<p class="empty">Aucun but.</p>`}
    ${d.shootout.length ? `<h2>Tirs au but</h2>${d.shootout.map(x => `<div class="ev ${x.home ? "" : "away"}"><span class="tm">${x.goal ? "✓" : "✗"}</span><span class="who">${esc(x.who)}<small>${esc(side(x.home))}</small></span></div>`).join("")}` : ""}
    ${d.shots.home.length ? `<h2>Tirs cadrés</h2><table class="tbl per"><thead><tr><th class="l"></th>${d.shots.home.map((_, i) => `<th>${i < 3 ? i + 1 + (i ? "e" : "er") : "Prol."}</th>`).join("")}<th>Total</th></tr></thead><tbody>
      <tr><td class="l">${esc(nmH)}</td>${d.shots.home.map(v => `<td>${esc(v)}</td>`).join("")}<td class="p">${esc(d.shots.home.reduce((a, b) => a + b, 0))}</td></tr>
      <tr><td class="l">${esc(nmA)}</td>${d.shots.away.map(v => `<td>${esc(v)}</td>`).join("")}<td class="p">${esc(d.shots.away.reduce((a, b) => a + b, 0))}</td></tr></tbody></table>` : ""}
    ${d.penalties.length ? `<h2>Pénalités</h2>${d.penalties.map(x => `<div class="ev ${x.home ? "" : "away"}"><span class="tm">${esc(x.p === "Prol." ? "Prol." : x.p + "e")} · ${esc(x.t)}</span><span class="who">${esc(x.who || "Équipe")}<small>${esc(side(x.home))}</small></span><span class="sc">${esc(x.min)} min</span></div>`).join("")}` : ""}
    <h2>Infos</h2><p class="muted">${[d.spectators ? `${d.spectators.toLocaleString("fr-CH")} spectateurs` : "", d.coaches.filter(Boolean).length ? "Entraîneurs : " + d.coaches.filter(Boolean).map(esc).join(" et ") : "", d.referees.length ? "Arbitres : " + d.referees.map(esc).join(", ") : ""].filter(Boolean).join("<br>")}</p>`;
  $("match").innerHTML = head + body + link(g);
  $("back").onclick = () => history.back();
}
const SIT = { powerplay: "en supériorité", shorthanded: "en infériorité", emptynet: "cage vide", emptyNet: "cage vide", penaltyshot: "penalty", penaltyShot: "penalty", pp1: "en supériorité", pp2: "à 5 contre 3", sh1: "en infériorité", sh2: "à 3 contre 5", en: "cage vide", ps: "penalty", eq: "", gwg: "but décisif" };
const link = g => `<p class="center" style="margin:22px 0"><a class="more" href="https://www.nationalleague.ch/game/${encodeURIComponent(g.id)}" target="_blank" rel="noopener">Fiche complète sur nationalleague.ch →</a></p>`;
let lastTab = "actu";
function show(t) {
  document.querySelectorAll("section").forEach(x => x.classList.toggle("on", x.id === "tab-" + t));
  document.querySelectorAll("nav button").forEach(x => x.classList.toggle("on", x.dataset.t === t || (t === "match" && x.dataset.t === lastTab)));
  scrollTo(0, 0);
}
document.addEventListener("click", e => { const el = e.target.closest("[data-game]"); if (!el) return; location.hash = "match/" + el.dataset.game; });
addEventListener("hashchange", route);
function route() { const m = location.hash.match(/^#match\/(.+)$/); if (m) detail(decodeURIComponent(m[1])); else show(lastTab); }

function teams() {
  const nm = names();
  const ids = [...new Set([...Object.keys(data.teams || {}), ...Object.keys(nm)])].filter(id => nm[id] || data.teams[id]);
  ids.sort((a, b) => short(nm[a] || a).localeCompare(short(nm[b] || b), "fr"));
  $("teams").innerHTML = ids.map(id => `<button data-id="${esc(id)}" class="${id === team ? "on" : ""}">${esc(short(nm[id] || data.teams[id]))}</button>`).join("");
}

function render() {
  hero(); ticker(); news(); games(); table(); teams();
  $("updated").textContent = data.updated ? "Mis à jour " + ago(data.updated) : "Chargement…";
}

async function load() {
  $("refresh").classList.add("busy");
  try { const r = await fetch("../data/data.json?t=" + Date.now(), { cache: "no-store" }); if (r.ok) data = await r.json(); }
  catch { /* hors ligne : on garde ce qu'on a */ }
  $("refresh").classList.remove("busy");
  render();
  if (location.hash.startsWith("#match/")) route();
}

const drawer = on => document.body.classList.toggle("menu", on);
$("burger").addEventListener("click", () => drawer(!document.body.classList.contains("menu")));
$("scrim").addEventListener("click", () => drawer(false));
$("nav").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; drawer(false);
  document.querySelectorAll("#nav button, section").forEach(x => x.classList.remove("on"));
  b.classList.add("on"); $("tab-" + b.dataset.t).classList.add("on"); lastTab = b.dataset.t; if (location.hash) history.replaceState(null, "", location.pathname); scrollTo(0, 0); });
$("filters").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return;
  filter = b.dataset.f; document.querySelectorAll("#filters button").forEach(x => x.classList.toggle("on", x === b)); news(); });
$("teams").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return;
  team = b.dataset.id; try { localStorage.setItem("team", team); } catch {} render(); });
$("refresh").addEventListener("click", load);
// Tirer la page vers le bas pour actualiser (l'app installée sur l'iPhone n'a pas ce geste d'elle-même).
{ let y0 = null; const ptr = $("ptr");
  addEventListener("touchstart", e => { y0 = scrollY <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener("touchmove", e => { if (y0 !== null) ptr.classList.toggle("on", e.touches[0].clientY - y0 > 70); }, { passive: true });
  addEventListener("touchend", () => { if (ptr.classList.contains("on")) { ptr.classList.remove("on"); load(); } y0 = null; }); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
setInterval(load, 5 * 60 * 1000);
// Aperçu : choix de la palette (gardé en mémoire).
{ const set = th => { document.documentElement.dataset.th = th; document.querySelectorAll("#pv button").forEach(b => b.classList.toggle("on", b.dataset.th === th)); try { localStorage.setItem("pvTheme", th); } catch {} };
  let th = "arena"; try { th = localStorage.getItem("pvTheme") || th; } catch {}
  set(th); $("pv").addEventListener("click", e => { const b = e.target.closest("button"); if (b) set(b.dataset.th); }); }
load();
}
