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
let data = { games: [], news: [], teams: {}, next: {}, last: {} }, filter = "all", tf = null; // tf : équipe choisie dans le filtre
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


// Regroupe les news qui parlent du même sujet (mots en commun dans les titres, publiées à moins de 48 h d'écart).
const STOP = new Set("avec sans contre apres avant pour dans plus cette leur leurs elle elles sont etre fait face lors entre vers chez tout tous tres mais nous vous match matchs saison hockey glace national league swiss suisse premier premiere nouveau nouvelle deux trois soir jour annee depuis encore toujours selon aussi comme quand dont ainsi apres".split(" "));
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const TEAMW = new Set("servette geneve genf gshc gotteron fribourg freiburg lausanne bern berne davos lugano ambri piotta biel bienne kloten ajoie tigers langnau zurich lions zoug rapperswil jona lakers scrj".split(" "));
const toks = n => new Set(norm(n.fr || n.title).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !STOP.has(w) && !TEAMW.has(w)));
const teamsOf = n => { const t = n.title + " " + (n.fr || ""); return Object.keys(KEYWORDS).filter(id => KEYWORDS[id].test(t)); };
// Deux news parlent du même sujet si elles partagent au moins 2 mots (hors noms d'équipes) et, quand les deux citent des équipes, les mêmes (celles de la plus courte liste toutes présentes dans l'autre).
// Une news rejoint un groupe seulement si elle ressemble à la majorité de ses articles (pas d'enchaînement de proche en proche).
function clusters(list) {
  const T = list.map(toks), E = list.map(teamsOf);
  const same = (i, j) => {
    if (Math.abs(list[i].at - list[j].at) > 48 * 36e5) return false;
    if (E[i].length && E[j].length && E[i].filter(x => E[j].includes(x)).length < Math.min(E[i].length, E[j].length)) return false;
    let c = 0; for (const w of T[i]) if (T[j].has(w)) c++;
    return c >= 2 && c / Math.max(1, Math.min(T[i].size, T[j].size)) >= 0.5;
  };
  const groups = [];
  [...list.keys()].sort((a, b) => list[b].at - list[a].at).forEach(i => {
    let best = null, bc = 0;
    for (const g of groups) { const c = g.filter(j => same(i, j)).length; if (c * 2 >= g.length && c > bc) { best = g; bc = c; } }
    best ? best.push(i) : groups.push([i]);
  });
  return groups.map(g => g.map(i => list[i])).map(items => {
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
  const re = KEYWORDS[team], fre = tf && KEYWORDS[tf];
  const txt = n => n.title + " " + (n.fr || "") + " " + (n.summary || "") + " " + (n.frSum || "");
  const hit = c => c.items.some(n => filter === "all" || n.lang === filter) && (!tf || c.items.some(n => fre && fre.test(txt(n))));
  const list = clusters(data.news).filter(hit);
  $("news").innerHTML = list.length ? list.map(c => { const n = c.rep, key = esc(n.url), open = openIds.has(n.url), isMine = re && c.items.some(x => re.test(x.title + " " + (x.fr || "")));
    const srcs = [...new Set(c.items.map(x => x.source))];
    return `<article class="card news ${isMine ? "mine" : ""} ${open ? "open" : ""}" data-key="${key}">
      <button class="nh"><span class="lgs">${badges(c)}</span><span class="nt"><span class="src">${esc(srcs.slice(0, 3).join(", "))}${srcs.length > 3 ? " +" + (srcs.length - 3) : ""} · ${esc(ago(c.at))}${c.items.length > 1 ? ` · ${c.items.length} articles` : ""}</span>
        <h3>${esc(n.fr || n.title)}</h3></span><i class="chev">⌄</i></button>
      <div class="nb">${c.summary ? `<p class="sum">${esc(c.summary)}</p>` : ""}
        <p class="srcs">Sources :</p><ul class="sl">${c.items.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener"><b>${esc(x.source)}</b> · ${esc(x.fr || x.title)}${x.fr ? ` <span class="muted">(traduit de l'${LANG[x.lang] || x.lang})</span>` : ""} →</a></li>`).join("")}</ul></div></article>`; }).join("")
    : `<p class="empty">${tf ? "Pas d'actu récente sur cette équipe." : "Rien pour l'instant."}</p>`;
}
// Filtre par équipe : une rangée de logos, sur l'Actu et sur les Matchs.
function teamFilter() {
  const nm = names(), order = (data.table || []).map(r => r.id).filter(id => nm[id]);
  const ids = [team, ...order.filter(id => id !== team)];
  const html = `<button class="all ${tf ? "" : "on"}" data-tf="">Toutes</button>` + ids.map(id =>
    `<button class="${tf === id ? "on" : ""}" data-tf="${esc(id)}" aria-label="${esc(short(nm[id]))}" title="${esc(short(nm[id]))}">${logo(id)}</button>`).join("");
  document.querySelectorAll("[data-tf]:not(button)").forEach(el => el.innerHTML = html);
}
document.addEventListener("click", e => { const b = e.target.closest("button[data-tf]"); if (!b) return;
  tf = b.dataset.tf && b.dataset.tf !== tf ? b.dataset.tf : null; teamFilter(); news(); games(); });
document.addEventListener("click", e => { const h = e.target.closest(".news .nh"); if (!h) return; const a = h.closest(".news"), k = a.dataset.key;
  a.classList.toggle("open"); const u = new DOMParser().parseFromString(k, "text/html").documentElement.textContent; a.classList.contains("open") ? openIds.add(u) : openIds.delete(u); });

// Bandeau fin : d'abord mon équipe (prochain match, puis dernier résultat), puis la dernière journée, le jour même et la prochaine journée.
function ticker() {
  const pill = (g, extra = "") => { const l = isLive(g), f = isFinal(g);
    return `<button class="ti ${mine(g) ? "me" : ""}" data-game="${esc(g.id)}">${logo(g.homeId)}<b class="${l ? "live" : ""}">${l || f ? esc(score(g)) : esc(time(g.at))}</b>${logo(g.awayId)}${extra}</button>`; };
  const ours = data.games.filter(mine);
  const nx = byId(data.next[team]) || ours.filter(g => !isFinal(g)).sort((a, b) => a.at - b.at)[0];
  const ls = byId(data.last[team]) || ours.filter(isFinal).sort((a, b) => b.at - a.at)[0];
  const head = [];
  if (nx) head.push(`<span class="td me">${isLive(nx) ? "En direct" : esc(when(nx.at))}</span>` + pill(nx));
  if (ls && ls !== nx) head.push(`<span class="td me">Dernier</span>` + pill(ls));
  const fin = data.games.filter(g => isFinal(g) && dayDiff(g.at) < 0), lastDay = fin.length ? when(fin[fin.length - 1].at) : null;
  const nextUp = data.games.find(g => !isFinal(g) && dayDiff(g.at) > 0), nextDay = nextUp ? when(nextUp.at) : null;
  const pick = data.games.filter(g => g !== nx && g !== ls && (dayDiff(g.at) === 0 || (lastDay && when(g.at) === lastDay && isFinal(g)) || (nextDay && when(g.at) === nextDay))).sort((a, b) => a.at - b.at);
  let day = "";
  $("ticker").innerHTML = head.join("") + (head.length ? `<span class="sep"></span>` : "") + pick.map(g => { const d = when(g.at), lab = d !== day ? `<span class="td">${esc(d)}</span>` : ""; day = d; return lab + pill(g); }).join("");
}

function games() {
  const sortMine = l => [...l.filter(mine), ...l.filter(g => !mine(g))];
  // Regroupe par jour, avec la date en petit titre.
  const byDay = (l, newest) => { const m = new Map(); for (const g of l) { const k = when(g.at); (m.get(k) || m.set(k, []).get(k)).push(g); }
    return [...m].map(([k, gs]) => `<p class="day">${esc(k)}</p>` + sortMine(gs).map(game).join("")).join(""); };
  const pool = tf ? data.games.filter(g => g.homeId === tf || g.awayId === tf) : data.games;
  const today = pool.filter(g => dayDiff(g.at) === 0).sort((a, b) => (isLive(b) - isLive(a)) || a.at - b.at);
  const done = pool.filter(g => isFinal(g) && dayDiff(g.at) < 0).sort((a, b) => b.at - a.at);
  const days = [...new Set(done.map(g => when(g.at)))].slice(0, tf ? 5 : 3); // une équipe : ses 5 derniers matchs
  const up = pool.filter(g => !isFinal(g) && dayDiff(g.at) > 0 && (tf || dayDiff(g.at) <= 4)).sort((a, b) => a.at - b.at).slice(0, tf ? 5 : 99);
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
  try { const r = await fetch(`data/games/${encodeURIComponent(id)}.json?t=${Date.now()}`, { cache: "no-store" }); if (r.ok) d = await r.json(); } catch {}
  if (location.hash !== "#match/" + id) return;
  const side = x => x ? nmH : nmA;
  const body = !d ? `<p class="empty">Fiche détaillée pas encore disponible.</p>` + preview : `
    <table class="tbl per"><thead><tr><th class="l"></th>${d.periods.map(p => `<th>${esc(p[0])}</th>`).join("")}<th>Total</th></tr></thead><tbody>
      <tr><td class="l">${esc(nmH)}</td>${d.periods.map(p => `<td>${esc(p[1] ?? 0)}</td>`).join("")}<td class="p">${esc(g.hs)}</td></tr>
      <tr><td class="l">${esc(nmA)}</td>${d.periods.map(p => `<td>${esc(p[2] ?? 0)}</td>`).join("")}<td class="p">${esc(g.as)}</td></tr></tbody></table>
    ${recap(g, d, nmH, nmA)}${stats(d, nmH, nmA)}
    <h2>Buts</h2>${d.goals.length ? d.goals.map(x => `<div class="ev ${x.home ? "" : "away"}"><span class="tm">${esc(x.p === "Prol." ? "Prol." : x.p + "e")} · ${esc(x.t)}</span>
      <span class="who"><b>${esc(x.who)}</b>${x.assists.length ? ` <span class="muted">(${esc(x.assists.join(", "))})</span>` : ""}<small>${esc(side(x.home))}${x.sit ? " · " + esc(SIT[x.sit] || x.sit) : ""}</small></span><span class="sc">${esc(x.score)}</span></div>`).join("") : `<p class="empty">Aucun but.</p>`}
    ${d.shootout.length ? `<h2>Tirs au but</h2><p class="recap" style="margin-top:6px">${[[true, nmH], [false, nmA]].map(([hm, n]) => { const t = d.shootout.filter(x => x.home === hm), ok = t.filter(x => x.goal);
      return `<b>${esc(n)}</b> ${ok.length}/${t.length}${ok.length ? " (" + ok.map(x => esc(x.who.split(" ").pop())).join(", ") + ")" : ""}`; }).join("<br>")}</p>` : ""}
    ${d.shots.home.length ? `<h2>Tirs cadrés</h2><table class="tbl per"><thead><tr><th class="l"></th>${d.shots.home.map((_, i) => `<th>${i < 3 ? i + 1 + (i ? "e" : "er") : "Prol."}</th>`).join("")}<th>Total</th></tr></thead><tbody>
      <tr><td class="l">${esc(nmH)}</td>${d.shots.home.map(v => `<td>${esc(v)}</td>`).join("")}<td class="p">${esc(d.shots.home.reduce((a, b) => a + b, 0))}</td></tr>
      <tr><td class="l">${esc(nmA)}</td>${d.shots.away.map(v => `<td>${esc(v)}</td>`).join("")}<td class="p">${esc(d.shots.away.reduce((a, b) => a + b, 0))}</td></tr></tbody></table>` : ""}
    <h2>Infos</h2><p class="muted">${[d.spectators ? `${d.spectators.toLocaleString("fr-CH")} spectateurs` : "", d.coaches.filter(Boolean).length ? "Entraîneurs : " + d.coaches.filter(Boolean).map(esc).join(" et ") : "", d.referees.length ? "Arbitres : " + d.referees.map(esc).join(", ") : ""].filter(Boolean).join("<br>")}</p>`;
  $("match").innerHTML = head + body + link(g);
  $("back").onclick = () => history.back();
}
// Résumé court écrit à partir de la fiche : vainqueur, scénario, buteur décisif, tirs et supériorité numérique.
function recap(g, d, nmH, nmA) {
  if (!isFinal(g) || g.hs === null) return "";
  const hw = g.hs > g.as, W = hw ? nmH : nmA, L = hw ? nmA : nmH, ws = Math.max(g.hs, g.as), ls = Math.min(g.hs, g.as);
  const how = g.status === "AP" ? " aux tirs au but" : g.status === "AOT" ? " après prolongation" : "";
  const out = [`<b>${esc(W)}</b> s'impose ${ws}–${ls}${how} ${hw ? "à domicile" : "à l'extérieur"} face à ${esc(L)}.`];
  const gs = d.goals || [];
  if (gs.length) {
    // Le vainqueur a-t-il été mené ?
    let worst = 0, at = null;
    for (const x of gs) { const [h, a] = x.score.split("–").map(Number), diff = hw ? h - a : a - h; if (diff < worst) { worst = diff; at = x.score; } }
    if (worst < 0) out.push(`Mené ${hw ? at : at.split("–").reverse().join("–")}, ${esc(W)} a renversé la situation.`);
    else if (gs[0].home === hw && ws - ls >= 3) out.push(`${esc(W)} a ouvert le score et n'a jamais été inquiété.`);
    const win = g.status === "AP" ? null : gs.find(x => x.home === hw && Number(x.score.split("–")[hw ? 0 : 1]) === ls + 1);
    if (win && win.who) out.push(`But décisif de ${esc(win.who)} (${win.p === "Prol." ? "en prolongation" : win.p + "e tiers, " + win.t}).`);
    const cnt = {}; for (const x of gs) if (x.who) cnt[x.who] = (cnt[x.who] || 0) + 1;
    const multi = Object.entries(cnt).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])[0];
    if (multi) out.push(`${multi[1] === 2 ? "Doublé" : multi[1] === 3 ? "Triplé" : multi[1] + " buts"} pour ${esc(multi[0])}.`);
  }
  const h = d.stats?.home, a = d.stats?.away;
  if (h && a && h.sog != null) {
    const dom = h.sog - a.sog >= 8 ? nmH : a.sog - h.sog >= 8 ? nmA : null;
    out.push(dom ? `${esc(dom)} a dominé aux tirs (${Math.max(h.sog, a.sog)}–${Math.min(h.sog, a.sog)}).` : `Match équilibré aux tirs (${h.sog}–${a.sog}).`);
    const pp = [[nmH, h], [nmA, a]].filter(([, t]) => t.ppg > 0).map(([n, t]) => `${esc(n)} ${t.ppg}/${t.ppo}`);
    if (pp.length) out.push(`En supériorité numérique : ${pp.join(", ")}.`);
  }
  return `<p class="recap">${out.join(" ")}</p>`;
}
// Statistiques avancées, face à face avec une barre de proportion.
function stats(d, nmH, nmA) {
  const h = d.stats?.home, a = d.stats?.away;
  if (!h || !a) return "";
  const pct = v => v == null ? "–" : Math.round(v) + " %";
  const sv = (ga, sa) => sa ? Math.round((1 - ga / sa) * 1000) / 10 + " %" : "–";
  const rows = [
    ["Tirs cadrés", h.sog, a.sog, h.sog, a.sog],
    ["Efficacité aux tirs", pct(h.sogPercentage), pct(a.sogPercentage), h.sogPercentage, a.sogPercentage],
    ["Arrêts du gardien", sv(h.ga, a.sog), sv(a.ga, h.sog), a.sog ? 1 - h.ga / a.sog : 0, h.sog ? 1 - a.ga / h.sog : 0],
    ["Supériorité numérique", `${h.ppg ?? 0}/${h.ppo ?? 0}`, `${a.ppg ?? 0}/${a.ppo ?? 0}`, h.ppPercentage, a.ppPercentage, `${pct(h.ppPercentage)}`, `${pct(a.ppPercentage)}`],
    ["Infériorité numérique", pct(h.pkPercentage), pct(a.pkPercentage), h.pkPercentage, a.pkPercentage, `${(h.pks ?? 0) - (h.pkga ?? 0)}/${h.pks ?? 0} tuées`, `${(a.pks ?? 0) - (a.pkga ?? 0)}/${a.pks ?? 0} tuées`],
    ["Mises au jeu gagnées", pct(h.foPercentage), pct(a.foPercentage), h.fow, a.fow, `${h.fow ?? 0}`, `${a.fow ?? 0}`],
    ["Tirs bloqués", h.bks, a.bks, h.bks, a.bks],
    ["Minutes de pénalité", h.pim, a.pim, h.pim, a.pim],
  ].filter(r => r[1] != null && r[2] != null);
  const bar = (x, y) => { x = +x || 0; y = +y || 0; const t = x + y || 1; return `<div class="sb"><i class="${x > y ? "hi" : ""}" style="width:${x / t * 100}%"></i><i class="${y > x ? "hi" : ""}" style="width:${y / t * 100}%;margin-left:0"></i></div>`; };
  return `<h2>Statistiques</h2><div class="sthead"><span>${esc(nmH)}</span><span>${esc(nmA)}</span></div><div class="stt">${rows.map(([lab, x, y, bx, by, sx, sy]) =>
    `<div class="sr"><div class="sv"><span>${esc(x)}${sx ? `<small>${esc(sx)}</small>` : ""}</span><em>${esc(lab)}</em><span>${esc(y)}${sy ? `<small>${esc(sy)}</small>` : ""}</span></div>${bar(bx, by)}</div>`).join("")}</div>`;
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
function route() { const m = location.hash.match(/^#match\/(.+)$/); if (m) return detail(decodeURIComponent(m[1]));
  const n = location.hash.match(/^#news\/(.+)$/); if (n) return openNews(decodeURIComponent(n[1])); show(lastTab); }
// Lien direct vers une news (#news/<adresse de l'article>), utilisé par le widget : ouvre sa carte dans l'Actu.
function openNews(url) {
  tf = null; lastTab = "actu"; document.querySelectorAll("#nav button").forEach(x => x.classList.toggle("on", x.dataset.t === "actu"));
  const c = clusters(data.news).find(c => c.items.some(n => n.url === url));
  if (c) { if (!c.items.some(n => filter === "all" || n.lang === filter)) filter = "all"; openIds.add(c.rep.url); }
  show("actu"); teamFilter(); news();
  history.replaceState(null, "", location.pathname);
  const el = c && [...document.querySelectorAll(".news")].find(a => a.dataset.key === esc(c.rep.url));
  if (el) requestAnimationFrame(() => el.scrollIntoView({ block: "start" }));
}

function teams() {
  const nm = names();
  const ids = [...new Set([...Object.keys(data.teams || {}), ...Object.keys(nm)])].filter(id => nm[id] || data.teams[id]);
  ids.sort((a, b) => short(nm[a] || a).localeCompare(short(nm[b] || b), "fr"));
  $("teams").innerHTML = ids.map(id => `<button data-id="${esc(id)}" class="${id === team ? "on" : ""}">${esc(short(nm[id] || data.teams[id]))}</button>`).join("");
}

function render() {
  ticker(); teamFilter(); news(); games(); table(); teams(); alerts?.draw();
  $("updated").textContent = data.updated ? "Mis à jour " + ago(data.updated) : "Chargement…";
}

async function load() {
  $("refresh").classList.add("busy");
  try { const r = await fetch("data/data.json?t=" + Date.now(), { cache: "no-store" }); if (r.ok) data = await r.json(); }
  catch { /* hors ligne : on garde ce qu'on a */ }
  $("refresh").classList.remove("busy");
  render();
  if (/^#(match|news)\//.test(location.hash)) route();
}

const drawer = on => document.body.classList.toggle("menu", on);
$("burger").addEventListener("click", () => drawer(!document.body.classList.contains("menu")));
$("scrim").addEventListener("click", () => drawer(false));
$("nav").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; drawer(false);
  document.querySelectorAll("#nav button, section").forEach(x => x.classList.remove("on"));
  b.classList.add("on"); $("tab-" + b.dataset.t).classList.add("on"); lastTab = b.dataset.t; if (location.hash) history.replaceState(null, "", location.pathname); scrollTo(0, 0); });
$("teams").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return;
  team = b.dataset.id; try { localStorage.setItem("team", team); } catch {} render(); alerts.teamChanged(); });
$("refresh").addEventListener("click", load);
// Tirer la page vers le bas pour actualiser (l'app installée sur l'iPhone n'a pas ce geste d'elle-même).
{ let y0 = null; const ptr = $("ptr");
  addEventListener("touchstart", e => { y0 = scrollY <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  addEventListener("touchmove", e => { if (y0 !== null) ptr.classList.toggle("on", e.touches[0].clientY - y0 > 70); }, { passive: true });
  addEventListener("touchend", () => { if (ptr.classList.contains("on")) { ptr.classList.remove("on"); load(); } y0 = null; }); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
setInterval(load, 5 * 60 * 1000);
// Thème Or sombre ou clair : suit l'iPhone, ou le choix fait avec le bouton lune/soleil (gardé en mémoire).
{ const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const set = (dark, save) => { document.documentElement.dataset.th = dark ? "or" : "orclair"; $("mode").innerHTML = dark ? SUN : MOON;
    $("mode").setAttribute("aria-label", dark ? "Passer en thème clair" : "Passer en thème sombre");
    document.querySelector('meta[name=theme-color]').content = dark ? "#15171B" : "#FFFFFF"; if (save) try { localStorage.setItem("mode", dark ? "dark" : "light"); } catch {} };
  let m = null; try { m = localStorage.getItem("mode"); } catch {}
  set(m ? m === "dark" : !matchMedia("(prefers-color-scheme: light)").matches);
  $("mode").addEventListener("click", () => set(document.documentElement.dataset.th !== "or", true)); }
// Toucher PuckDog ramène à l'accueil (Actu, haut de page, sans filtre).
$("home").addEventListener("click", e => { e.preventDefault(); drawer(false); tf = null; lastTab = "actu";
  document.querySelectorAll("#nav button").forEach(x => x.classList.toggle("on", x.dataset.t === "actu"));
  if (location.hash) history.replaceState(null, "", location.pathname); show("actu"); teamFilter(); news(); games(); });
if ("serviceWorker" in navigator) {
  // Quand une nouvelle version du site arrive, on recharge une fois pour l'afficher tout de suite.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => r.update()).catch(() => {});
}
// Alertes de but : notification à chaque but de mon équipe (ou de tous les matchs), via le service notifs/ sur Cloudflare.
const alerts = (() => {
  const API = "https://puckdog-notifs.ffredogg.workers.dev";
  const box = $("alerts"), ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
  let mode = get("alerts", "team"), newsMode = get("alertsNews", "team"), sub = null, msg = "", busy = false;
  const ok = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const teamName = () => short(names()[team] || data.teams[team] || "mon équipe");
  const post = (path, body) => fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(r => r.json().then(j => { if (!r.ok) throw new Error(j.error || "erreur " + r.status); return j; }));
  const save = () => post("/subscribe", { sub: sub.toJSON(), teams: mode === "all" ? "all" : [team], news: newsMode });
  function draw() {
    if (!box) return;
    if (!ok) { box.innerHTML = `<p class="muted">${ios && !standalone
      ? "Pour recevoir une notification à chaque but, ajoute d'abord PuckDog à l'écran d'accueil (bouton Partager, puis « Sur l'écran d'accueil »), puis ouvre l'app depuis son icône."
      : "Cet appareil ne permet pas les notifications (sur iPhone : iOS 16.4 ou plus récent, app ouverte depuis l'écran d'accueil)."}</p>`; return; }
    if (Notification.permission === "denied") { box.innerHTML = `<p class="muted">Les notifications sont bloquées. Autorise-les dans Réglages, Notifications, PuckDog.</p>`; return; }
    box.innerHTML = `<p class="muted">${sub ? "Activées. Tu reçois une notification :" : "Reçois une notification à chaque but (en 1 à 2 minutes) et à chaque nouvelle actu."}</p>
      <p class="lbl">Buts</p>
      <div class="teams"><button data-m="team" class="${mode === "team" ? "on" : ""}">${esc(teamName())}</button><button data-m="all" class="${mode === "all" ? "on" : ""}">Tous les matchs</button></div>
      <p class="lbl">Nouvelles actus</p>
      <div class="teams three">${[["off", "Aucune"], ["team", "Mon équipe"], ["all", "Toutes"]].map(([k, t]) => `<button data-n="${k}" class="${newsMode === k ? "on" : ""}">${esc(t)}</button>`).join("")}</div>
      <div class="act">${sub ? `<button data-a="test" class="ghost" ${busy ? "disabled" : ""}>Tester</button><button data-a="off" class="ghost" ${busy ? "disabled" : ""}>Désactiver</button>`
        : `<button data-a="on" ${busy ? "disabled" : ""}>Activer les alertes</button>`}</div>${msg ? `<p class="muted msg">${esc(msg)}</p>` : ""}`;
  }
  async function act(a) {
    busy = true; msg = ""; draw();
    try {
      const reg = await navigator.serviceWorker.ready;
      if (a === "on") {
        if (await Notification.requestPermission() !== "granted") throw new Error("Notifications refusées.");
        const { key } = await (await fetch(API + "/key")).json();
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)) });
        await save(); msg = "C'est prêt ! Touche « Tester » pour vérifier.";
      } else if (a === "test") { await post("/test", { sub: sub.toJSON() }); msg = "Notification de test envoyée."; }
      else if (a === "off") { await post("/unsubscribe", { sub: sub.toJSON() }).catch(() => {}); await sub.unsubscribe(); sub = null; msg = "Alertes désactivées."; }
    } catch (e) { msg = "Oups : " + (e.message || e); }
    busy = false; draw();
  }
  box?.addEventListener("click", async e => {
    const m = e.target.closest("[data-m]"), b = e.target.closest("[data-a]"), n = e.target.closest("[data-n]");
    if (n && n.dataset.n !== newsMode) { newsMode = n.dataset.n; try { localStorage.setItem("alertsNews", newsMode); } catch {} if (sub) save().catch(() => {}); draw(); }
    if (m && m.dataset.m !== mode) { mode = m.dataset.m; try { localStorage.setItem("alerts", mode); } catch {} if (sub) save().catch(() => {}); draw(); }
    if (b && !busy) act(b.dataset.a);
  });
  if (ok) navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription()).then(s => { sub = s; if (s) save().catch(() => {}); draw(); });
  draw();
  return { draw, teamChanged() { if (sub && (mode === "team" || newsMode === "team")) save().catch(() => {}); draw(); } };
})();
load();
}
