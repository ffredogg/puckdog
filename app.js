{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const FINAL = /^(FT|AOT|AET|AP|PEN|AW|AWD)$/, WAIT = /^(NS|TBD|PST|CANC|)$/;
const EXTRA = { AOT: "ap. prol.", AET: "ap. prol.", AP: "tirs au but", PEN: "tirs au but", PST: "reporté", CANC: "annulé" };
const KEYWORDS = { // mots qui signalent une équipe dans un titre
  "140977": /servette|gshc|genf|genève|geneve/i, "140976": /gottéron|gotteron|fribourg|freiburg/i, "141409": /lausanne|\blhc\b/i,
  "140968": /\bbern\b|\bberne\b|\bscb\b/i, "140974": /davos|\bhcd\b/i, "140973": /lugano/i, "140972": /ambr[iì]/i, "141130": /biel|bienne/i,
  "142471": /kloten/i, "141408": /ajoie/i, "140969": /tigers|langnau/i,
};
let data = { games: [], news: [], teams: {}, next: {}, last: {} }, filter = "all";
let team = (() => { try { return localStorage.getItem("team") || "140977"; } catch { return "140977"; } })();

const short = n => String(n || "?").replace(/^(HC|EHC|SC|EV)\s+/, "").replace(/\s+HC$/, "");
const isFinal = g => FINAL.test(g.status);
const isLive = g => !isFinal(g) && !WAIT.test(g.status) && (g.hs !== null || Date.now() >= g.at);
const score = g => g.hs !== null && g.as !== null ? `${g.hs}–${g.as}` : "–";
const time = at => new Intl.DateTimeFormat("fr-CH", { hour: "2-digit", minute: "2-digit" }).format(at);
const dayDiff = at => { const d = x => { const t = new Date(x); return Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 864e5; }; return d(at) - d(Date.now()); };
const when = at => { const d = dayDiff(at); return d === 0 ? "Aujourd'hui" : d === 1 ? "Demain" : d === -1 ? "Hier" : new Intl.DateTimeFormat("fr-CH", { weekday: "short", day: "numeric", month: "short" }).format(at); };
const ago = at => { const m = Math.max(1, Math.round((Date.now() - at) / 6e4)); return m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : when(at); };
const names = () => { const m = {}; for (const g of data.games) { if (g.homeId) m[g.homeId] = g.home; if (g.awayId) m[g.awayId] = g.away; } return m; };
const mine = g => g.homeId === team || g.awayId === team;
const byId = id => data.games.find(g => g.id === id);

function game(g) {
  const l = isLive(g), f = isFinal(g);
  const s = l || f ? score(g) : time(g.at), sub = l ? "en cours" : f ? (EXTRA[g.status] || "final") : (EXTRA[g.status] || when(g.at));
  return `<div class="card game"><div class="t ${g.homeId === team ? "me" : ""}">${esc(short(g.home))}</div>
    <div class="s ${l ? "live" : ""}">${esc(s)}<small>${esc(sub)}</small></div>
    <div class="t r ${g.awayId === team ? "me" : ""}">${esc(short(g.away))}</div></div>`;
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
    <div><div class="lbl">${board && isLive(board) ? "En direct" : "Dernier match"} · ${esc(short(nm))}</div>
      <div class="score ${board && isLive(board) ? "live" : ""}">${board ? esc(score(board)) : "–"}</div>
      <div class="who">${board ? "vs " + esc(opp(board)) : "Pas encore de résultat"}</div>
      <div class="lbl">${esc(res(board))}</div></div>
    <div><div class="lbl">Prochain match</div>
      <div class="next">${up ? esc(opp(up)) : "Aucun prévu"}</div>
      <div class="lbl">${up ? `${esc(when(up.at))} · ${esc(time(up.at))} · ${up.homeId === team ? "à domicile" : "à l'extérieur"}` : ""}</div></div></div>`;
}

function news() {
  const re = KEYWORDS[team];
  const list = data.news.filter(n => filter === "all" || (filter === "team" ? re && re.test(n.title + " " + (n.fr || "")) : n.lang === filter));
  $("news").innerHTML = list.length ? list.map(n => `<a class="card news ${re && re.test(n.title + " " + (n.fr || "")) ? "mine" : ""}" href="${esc(n.url)}" target="_blank" rel="noopener">
    <div class="src">${esc(n.source)} · ${esc(ago(n.at))}${n.fr ? " · traduit de l'" + (n.lang === "de" ? "allemand" : n.lang === "it" ? "italien" : "anglais") : ""}</div><h3>${esc(n.fr || n.title)}</h3>${(n.frSum || (n.lang === "fr" && n.summary)) ? `<p class="sum">${esc(n.frSum || n.summary)}</p>` : ""}<span class="more">Lire l'article sur ${esc(n.source)} →</span></a>`).join("") : `<p class="empty">Rien pour l'instant.</p>`;
}

function games() {
  const up = data.games.filter(g => !isFinal(g) && dayDiff(g.at) >= 0).sort((a, b) => (isLive(b) - isLive(a)) || a.at - b.at);
  const done = data.games.filter(isFinal).sort((a, b) => b.at - a.at);
  const sortMine = l => [...l.filter(mine), ...l.filter(g => !mine(g))];
  $("upcoming").innerHTML = up.length ? sortMine(up).map(game).join("") : `<p class="empty">Pas de match prévu ces prochains jours.</p>`;
  $("results").innerHTML = done.length ? done.slice(0, 20).map(game).join("") : `<p class="empty">Pas de résultat récent.</p>`;
}

const STREAK = { W: ["w", "Victoire"], OW: ["w ot", "Victoire ap. prol. ou tirs au but"], SOW: ["w ot", "Victoire aux tirs au but"],
  L: ["l", "Défaite"], OL: ["l ot", "Défaite ap. prol. ou tirs au but"], SOL: ["l ot", "Défaite aux tirs au but"] };
const streak = a => (a || []).map(x => { const [c, t] = STREAK[x] || (/W/.test(x) ? ["w ot", "Victoire"] : ["l ot", "Défaite"]); return `<i class="${c}" title="${t}"></i>`; }).join("");

function table() {
  const t = data.table || [], re = KEYWORDS[team];
  $("table").innerHTML = t.length ? `<table class="tbl"><thead><tr><th>#</th><th class="l">Équipe</th><th>MJ</th><th>Diff.</th><th>Pts</th><th class="f">Forme</th></tr></thead><tbody>${t.map(r =>
    `<tr class="${re && re.test(r.name) ? "me" : ""}"><td>${esc(r.rank)}</td><td class="l">${esc(r.name)}</td><td>${esc(r.gp)}</td><td>${r.gf - r.ga > 0 ? "+" : ""}${esc(r.gf - r.ga)}</td><td class="p">${esc(r.pts)}</td><td class="f">${streak(r.streak)}</td></tr>`).join("")}</tbody></table>`
    : `<p class="empty">Classement pas encore disponible.</p>`;
}

function teams() {
  const nm = names();
  const ids = [...new Set([...Object.keys(data.teams || {}), ...Object.keys(nm)])].filter(id => nm[id] || data.teams[id]);
  ids.sort((a, b) => short(nm[a] || a).localeCompare(short(nm[b] || b), "fr"));
  $("teams").innerHTML = ids.map(id => `<button data-id="${esc(id)}" class="${id === team ? "on" : ""}">${esc(short(nm[id] || data.teams[id]))}</button>`).join("");
}

function render() {
  hero(); news(); games(); table(); teams();
  $("updated").textContent = data.updated ? "Mis à jour " + ago(data.updated) : "Chargement…";
}

async function load() {
  $("refresh").classList.add("busy");
  try { const r = await fetch("data/data.json?t=" + Date.now(), { cache: "no-store" }); if (r.ok) data = await r.json(); }
  catch { /* hors ligne : on garde ce qu'on a */ }
  $("refresh").classList.remove("busy");
  render();
}

$("nav").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return;
  document.querySelectorAll("nav button, section").forEach(x => x.classList.remove("on"));
  b.classList.add("on"); $("tab-" + b.dataset.t).classList.add("on"); scrollTo(0, 0); });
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
if ("serviceWorker" in navigator) {
  // Quand une nouvelle version du site arrive, on recharge une fois pour l'afficher tout de suite.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => r.update()).catch(() => {});
}
load();
}
