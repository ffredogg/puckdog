// PuckDog : alertes de but par notification (Web Push), sur Cloudflare Workers (offre gratuite).
// Toutes les minutes, on lit la liste des matchs du jour publiée par le site, puis la fiche officielle
// (National League) des matchs en cours. Chaque nouveau but part en notification aux iPhones abonnés.
import { DurableObject } from "cloudflare:workers";

const SITE = "https://puckdog.fredog.ch";
const NL = "https://www.nationalleague.ch/api/";
const UA = { "User-Agent": "puckdog-notifs/1.0 (+https://puckdog.fredog.ch)" };
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json", ...CORS } });

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    return hub(env).fetch(req);
  },
  async scheduled(_, env, ctx) { ctx.waitUntil(hub(env).tick()); },
};
const hub = env => env.HUB.get(env.HUB.idFromName("main"));

export class Hub extends DurableObject {
  async fetch(req) {
    const url = new URL(req.url), s = this.ctx.storage;
    try {
      if (url.pathname === "/key" && req.method === "GET") return json({ key: (await this.vapid()).pub });
      if (url.pathname === "/status" && req.method === "GET") {
        const subs = (await s.get("subs")) || {};
        return json({ ok: true, subscribers: Object.keys(subs).length, lastTick: (await s.get("lastTick")) || null, lastError: (await s.get("lastError")) || null });
      }
      if (req.method !== "POST") return json({ error: "not found" }, 404);
      const body = await req.json();
      const sub = body.sub, ep = sub?.endpoint;
      if (!/^https:\/\//.test(ep || "")) return json({ error: "abonnement invalide" }, 400);
      const subs = (await s.get("subs")) || {};
      if (url.pathname === "/subscribe") {
        if (!sub.keys?.p256dh || !sub.keys?.auth) return json({ error: "clés manquantes" }, 400);
        const teams = body.teams === "all" ? "all" : (Array.isArray(body.teams) ? body.teams.map(String).slice(0, 20) : []);
        subs[ep] = { sub: { endpoint: ep, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, teams, at: Date.now() };
        await s.put("subs", subs);
        return json({ ok: true });
      }
      if (url.pathname === "/unsubscribe") { delete subs[ep]; await s.put("subs", subs); return json({ ok: true }); }
      if (url.pathname === "/test") {
        const one = subs[ep]; if (!one) return json({ error: "pas abonné" }, 404);
        const r = await this.push(one.sub, { title: "PuckDog", body: "Les alertes de but fonctionnent. 🏒", url: "./" });
        return json({ ok: r.ok, status: r.status });
      }
      return json({ error: "not found" }, 404);
    } catch (e) { return json({ error: String(e.message || e) }, 500); }
  }

  // Clés VAPID : créées une seule fois, puis gardées ici.
  async vapid() {
    let v = await this.ctx.storage.get("vapid");
    if (!v) {
      const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
      v = { jwk: await crypto.subtle.exportKey("jwk", k.privateKey), pub: b64u(await crypto.subtle.exportKey("raw", k.publicKey)) };
      await this.ctx.storage.put("vapid", v);
    }
    return v;
  }

  async push(sub, msg) { return sendPush(sub, JSON.stringify(msg), await this.vapid()); }

  async tick() {
    const s = this.ctx.storage, now = Date.now();
    await s.put("lastTick", now);
    try {
      const r = await fetch(SITE + "/data/live.json?t=" + now, { headers: UA, cf: { cacheTtl: 0 } });
      if (!r.ok) throw new Error("live.json HTTP " + r.status);
      const { games = [] } = await r.json();
      // Matchs en cours : commencés (ou sur le point de l'être) et pas encore marqués comme terminés.
      const live = games.filter(g => g.at - 5 * 6e4 <= now && now <= g.at + 4 * 36e5 && !/^(FT|AOT|AP)$/.test(g.status));
      const seen = (await s.get("seen")) || {};
      let changed = false;
      for (const id of Object.keys(seen)) if (now - seen[id].at > 864e5) { delete seen[id]; changed = true; }
      for (const g of live) {
        const d = await (await fetch(NL + "games/" + g.id + "?lang=fr-CH", { headers: UA })).json();
        const goals = (d.actions || []).flatMap(p => (p.actions || []).map(a => ({ ...a, per: p.overtime ? "prolongation" : p.third == 1 ? "1er tiers" : `${p.third}e tiers` }))).filter(a => a.action === "goal");
        const st = seen[g.id] || (seen[g.id] = { at: g.at, keys: [], first: true });
        const fresh = goals.filter(a => !st.keys.includes(key(a)));
        if (!fresh.length && !st.first) continue;
        // Premier passage sur un match déjà commencé : on note les buts existants sans alerter.
        const silent = st.first && now - g.at > 5 * 6e4;
        st.first = false; st.keys.push(...fresh.map(key)); changed = true;
        if (silent) continue;
        for (const a of fresh) await this.notify(g, a);
      }
      if (changed) await s.put("seen", seen);
      await s.delete("lastError");
    } catch (e) { await s.put("lastError", { at: now, msg: String(e.message || e) }); }
  }

  async notify(g, a) {
    const subs = (await this.ctx.storage.get("subs")) || {};
    const scorer = a.homeTeam ? g.home : g.away;
    const who = [a.playerFirstName, a.playerLastName].filter(Boolean).join(" ");
    const assists = [[a.assist1FirstName, a.assist1LastName], [a.assist2FirstName, a.assist2LastName]].map(x => x.filter(Boolean).join(" ")).filter(Boolean);
    const sit = { powerplay: "en supériorité", pp: "en supériorité", shorthanded: "en infériorité", sh: "en infériorité", emptynet: "cage vide", en: "cage vide", penaltyshot: "sur penalty" }[String(a.goalSituation || "").toLowerCase().replace(/[^a-z]/g, "")] || "";
    const msg = {
      title: `🚨 But de ${short(scorer)} !`,
      body: `${short(g.home)} ${a.homeTeamResult}–${a.awayTeamResult} ${short(g.away)}\n` +
        [who + (assists.length ? ` (${assists.join(", ")})` : ""), [a.per, clock(a.time), sit].filter(Boolean).join(", ")].filter(Boolean).join(" · "),
      url: "./#match/" + g.id, tag: g.id + "-" + key(a),
    };
    let dirty = false;
    for (const [ep, one] of Object.entries(subs)) {
      if (one.teams !== "all" && !one.teams.includes(g.homeId) && !one.teams.includes(g.awayId)) continue;
      try {
        const r = await this.push(one.sub, msg);
        if (r.status === 404 || r.status === 410) { delete subs[ep]; dirty = true; } // iPhone désabonné
      } catch { /* on réessaiera au prochain but */ }
    }
    if (dirty) await this.ctx.storage.put("subs", subs);
  }
}

const key = a => `${a.per}-${a.time}-${a.homeTeam ? "h" : "a"}`;
const clock = s => { s = String(+s || 0).padStart(3, "0"); return `${+s.slice(0, -2)}:${s.slice(-2)}`; }; // « 2630 » = 26:30
const short = n => String(n || "?").replace(/^(HC|EHC|SC|EV)\s+/, "").replace(/\s+HC$/, "").replace(/^SCRJ Lakers$/, "Rapperswil");

// ---------- Web Push (RFC 8030 / 8291 / 8292), sans dépendance ----------
const enc = new TextEncoder();
export const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const hkdf = async (salt, ikm, info, len) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info },
  await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), len * 8));

export async function encrypt(payload, p256dh, auth) {
  const ua = unb64u(p256dh), secret = unb64u(auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(secret, shared, cat(enc.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(payload), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), as, ct); // en-tête : sel, taille d'enregistrement 4096, clé publique
}

export async function vapidHeader(endpoint, v) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE })));
  const key = await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head + "." + claims));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${v.pub}`;
}

export async function sendPush(sub, payload, v) {
  const body = await encrypt(payload, sub.keys.p256dh, sub.keys.auth);
  return fetch(sub.endpoint, { method: "POST", body, headers: {
    Authorization: await vapidHeader(sub.endpoint, v), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
    TTL: "900", Urgency: "high",
  } });
}
