// Sonde temporaire : cherche des flux RSS sur des sites candidats.
const UA = { "User-Agent": "Mozilla/5.0 (puckdog feed probe)" };
const pages = ["https://www.rts.ch/sport/hockey/","https://www.letemps.ch/sport","https://www.tdg.ch/sports/hockey","https://www.24heures.ch/sports/hockey",
 "https://www.lenouvelliste.ch/sport/hockey/","https://www.arcinfo.ch/sport/hockey/","https://www.hockeyfans.ch/","https://www.nzz.ch/sport/eishockey",
 "https://www.blick.ch/sport/eishockey/","https://www.rsi.ch/sport/hockey/","https://www.nhl.com/news","https://www.iihf.com/en/news","https://www.watson.ch/fr/sport/hockey"];
const guesses = ["https://www.rts.ch/sport/hockey/?format=rss/news","https://www.rts.ch/sport/?format=rss/news","https://www.letemps.ch/sport.rss","https://www.letemps.ch/articles.rss",
 "https://partner-feeds.publishing.tamedia.ch/rss/tdg/sports","https://partner-feeds.publishing.tamedia.ch/rss/24heures/sports","https://partner-feeds.20min.ch/rss/20minutes/sports-hockey",
 "https://www.hockeyfans.ch/rss","https://www.hockeyfans.ch/news/rss","https://www.nzz.ch/sport/eishockey.rss","https://www.nzz.ch/sport.rss","https://www.blick.ch/sport/eishockey/rss.xml",
 "https://www.blick.ch/fr/sport/hockey/rss.xml","https://www.rsi.ch/sport/hockey/?f=rss","https://www.nhl.com/rss/news.xml","https://www.nhl.com/news/rss","https://www.iihf.com/en/news/rss",
 "https://www.lenouvelliste.ch/sport/hockey/rss","https://www.arcinfo.ch/sport/hockey/rss","https://www.watson.ch/fr/rss","https://www.watson.ch/api/1.0/rss/index.xml?tag=Hockey"];
const t = async (u) => { try { const r = await fetch(u, { headers: UA, redirect: "follow", signal: AbortSignal.timeout(15000) }); return [r.status, r.url, await r.text()]; } catch (e) { return [0, u, String(e.message)]; } };
const count = x => (x.match(/<item[\s>]/gi) || x.match(/<entry[\s>]/gi) || []).length;
const found = new Set(guesses);
for (const p of pages) {
  const [s, url, html] = await t(p);
  const links = [...html.matchAll(/<link[^>]+type="application\/(?:rss|atom)\+xml"[^>]*>/gi)].map(m => (m[0].match(/href="([^"]+)"/) || [])[1]).filter(Boolean).map(h => new URL(h.replace(/&amp;/g,"&"), url).href);
  const any = [...html.matchAll(/href="([^"]*(?:rss|feed)[^"]*)"/gi)].map(m => m[1]).slice(0, 8);
  console.log("PAGE", s, p, "alt:", links.join(" "), "| rsslinks:", any.join(" "));
  links.forEach(l => found.add(l));
}
for (const u of found) { const [s, url, x] = await t(u); const first = (x.match(/<item[\s\S]*?<title>([\s\S]*?)<\/title>/i) || x.match(/<entry[\s\S]*?<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || ""; console.log("FEED", s, count(x), u, "->", url === u ? "" : url, "|", first.replace(/<!\[CDATA\[|\]\]>/g,"").slice(0, 90)); }
