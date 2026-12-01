// Live box scores for prop lines. Pages call liveSpan() when rendering a prop row and
// liveStart(games) once; this polls /api/live and fills every span in place.
const LIVE_PARTS = { pts: ["pts"], reb: ["reb"], ast: ["ast"], fg3m: ["fg3m"], stl: ["stl"], blk: ["blk"],
  pra: ["pts", "reb", "ast"], pr: ["pts", "reb"], pa: ["pts", "ast"], ra: ["reb", "ast"] };
const LIVE = { games: {}, games_in: [], timer: null, map: null, hooks: [] };

function liveSpan(gameId, playerId, stat, line, pick) {
  const side = /^over/i.test(pick || "") ? "over" : /^under/i.test(pick || "") ? "under" : "";
  const el = h("span", { class: "live", "data-g": gameId, "data-p": playerId, "data-s": stat, "data-l": line, "data-side": side, hidden: true });
  liveFillOne(el);
  return el;
}

function liveFillOne(el) {
  const g = LIVE.games[el.dataset.g];
  if (!g || g.status === 1) { el.hidden = true; return; }
  const p = g.players[el.dataset.p];
  const parts = LIVE_PARTS[el.dataset.s];
  const final = g.status === 3;
  if (!parts) { el.hidden = true; return; }
  const when = final ? "Final" : (g.text || `Q${g.period} ${g.clock}`);
  if (!final && !Object.keys(g.players || {}).length) {  // box score not loaded yet: don't claim he hasn't played
    el.textContent = `Live · ${when}`; el.className = "live on"; el.hidden = false; return;
  }
  if (!p || !p.min) {
    el.textContent = final ? "Didn't play" : `Hasn't played yet · ${when}`;
    el.className = "live"; el.hidden = false; return;
  }
  const v = parts.reduce((s, k) => s + (p[k] || 0), 0);
  const line = parseFloat(el.dataset.l), side = el.dataset.side;
  let res = "", cls = "";
  if (side && v > line) { res = side === "over" ? "Hit" : "Lost"; cls = side === "over" ? "pos" : "neg"; }
  else if (side && final) { res = side === "under" ? "Hit" : "Missed"; cls = side === "under" ? "pos" : "neg"; }
  el.replaceChildren(
    final ? "Finished with " : "Currently has ", h("b", {}, v),
    ` · ${Math.round(p.min)} min · ${when}`,
    ...(res ? [h("em", { class: cls }, " · " + res)] : []));
  el.className = "live" + (final ? " done" : " on");
  el.hidden = false;
}
function liveFill() {
  document.querySelectorAll("span.live").forEach(liveFillOne);
  document.querySelectorAll("span.livegame").forEach(liveGameFill);
}

// ---- game picks: live score and how the pick is doing ----
// item: a pick with market, side ("home"/"away"/"over"/"under"), line (from the picked side), short, game_id
function pickStatus(lg, item) {
  if (!lg || lg.status === 1) return null;
  const final = lg.status === 3, hp = lg.home_pts, ap = lg.away_pts;
  if (item.market === "total") {
    const tot = hp + ap, line = item.line;
    if (item.side === "over") {
      if (tot > line) return { txt: "Hit", cls: "pos" };
      if (final) return { txt: tot === line ? "Push" : "Missed", cls: tot === line ? "" : "neg" };
      return { txt: `${tot} so far, needs ${Math.floor(line - tot) + 1} more`, cls: "" };
    }
    if (tot > line) return { txt: "Lost", cls: "neg" };
    if (final) return { txt: tot === line ? "Push" : "Hit", cls: tot === line ? "" : "pos" };
    return { txt: `${tot} so far, ${Math.ceil(line - tot) - 1 >= 0 ? Math.ceil(line - tot) - 1 : 0} to spare`, cls: "" };
  }
  const lead = item.side === "home" ? hp - ap : ap - hp;
  if (item.market === "moneyline") {
    if (final) return lead > 0 ? { txt: "Won", cls: "pos" } : { txt: "Lost", cls: "neg" };
    return lead > 0 ? { txt: `Winning by ${lead}`, cls: "pos" } : lead < 0 ? { txt: `Losing by ${-lead}`, cls: "neg" } : { txt: "Tied", cls: "" };
  }
  const m = lead + (item.line || 0);
  if (final) return m > 0 ? { txt: "Covered", cls: "pos" } : m < 0 ? { txt: "Missed", cls: "neg" } : { txt: "Push", cls: "" };
  return m > 0 ? { txt: `Covering by ${m}`, cls: "pos" } : m < 0 ? { txt: `Not covering, short by ${-m}`, cls: "neg" } : { txt: "Right on the line", cls: "" };
}
const scoreLine = (lg) => `${ourTeam(lg.away)} ${lg.away_pts}, ${ourTeam(lg.home)} ${lg.home_pts} · ${lg.status === 3 ? "Final" : lg.text}`;

function liveGameSpan(item) {
  const el = h("span", { class: "livegame", hidden: true });
  el._item = item;
  liveGameFill(el);
  return el;
}
function liveGameFill(el) {
  const it = el._item, lg = it && LIVE.games[it.game_id];
  const st = lg && pickStatus(lg, it);
  if (!st) { el.hidden = true; return; }
  el.replaceChildren(scoreLine(lg), " · ", h("em", { class: st.cls }, st.txt));
  el.className = "livegame" + (lg.status === 2 ? " on" : " done");
  el.hidden = false;
}

// ESPN team codes that differ from ours
const ESPN_TEAM = { WSH: "WAS", NY: "NYK", UTAH: "UTA", NO: "NOP", SA: "SAS", GS: "GSW", PHO: "PHX" };
const ourTeam = (t) => ESPN_TEAM[t] || t;

// a small note when live data is down or delayed; the picks themselves never depend on it
function liveNote(text) {
  let el = document.getElementById("live-note");
  if (!text) { if (el) el.hidden = true; return; }
  if (!el) {
    const main = document.querySelector("main");
    if (!main) return;
    el = h("p", { id: "live-note", class: "live-note", role: "status" });
    main.prepend(el);
  }
  el.textContent = text;
  el.hidden = false;
}

async function livePoll() {
  clearTimeout(LIVE.timer);
  let wait = 20000;
  if (document.visibilityState === "visible" && LIVE.games_in.length) {
    try {
      if (!LIVE.map) LIVE.map = await load("live_ids.json");
      if (!LIVE.map.date) return;
      const r = await fetch(`api/live?date=${LIVE.map.date.replaceAll("-", "")}`);
      if (r.ok) {
        const d = await r.json();
        liveNote(d.stale ? "Live scores are delayed right now; showing the last update we have." : "");
        const byTeams = Object.fromEntries(LIVE.games_in.map((g) => [g.away + "@" + g.home, g.game_id]));
        LIVE.games = {};
        for (const [event, g] of Object.entries(d.games || {})) {
          const gid = byTeams[ourTeam(g.away) + "@" + ourTeam(g.home)];
          if (!gid) continue;
          const players = {};
          for (const [a, p] of Object.entries(g.players || {})) if (LIVE.map.athletes[a]) players[LIVE.map.athletes[a]] = p;
          LIVE.games[gid] = { ...g, event, players };
        }
        liveFill();
        LIVE.hooks.forEach((f) => f());
        const states = Object.values(LIVE.games).map((g) => g.status);
        // all done: stop; nothing in progress yet: check every 2 minutes
        if (states.length && states.every((s) => s === 3)) return;
        if (!states.includes(2)) wait = 120000;
      } else { wait = r.status === 429 ? 120000 : 60000; liveNote("Live scores are unavailable right now. Tonight's picks are unaffected."); }
    } catch (e) { console.warn("live stats", e); wait = 60000; liveNote("Live scores are unavailable right now. Tonight's picks are unaffected."); }
  }
  LIVE.timer = setTimeout(livePoll, wait);
}
// games: [{game_id, away, home}] with our team codes
function liveStart(games) {
  const seen = new Set();
  LIVE.games_in = games.filter((g) => g && g.game_id && g.away && g.home && !seen.has(g.game_id) && seen.add(g.game_id));
  livePoll();
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && LIVE.games_in.length) livePoll(); });

// ---- tonight's running tally: what $100 on every pick in a list has won or lost so far ----
// result of one pick: "win" | "loss" | "push" | "void" (didn't play) | null (not decided yet)
function propResult(it) {
  const g = LIVE.games[it.game_id];
  if (!g || g.status === 1) return null;
  const final = g.status === 3, parts = LIVE_PARTS[it.market];
  const side = /^over/i.test(it.pick || "") ? "over" : /^under/i.test(it.pick || "") ? "under" : "";
  if (!parts || !side) return null;
  const p = (g.players || {})[it.player_id];
  if (!p || !p.min) return final && Object.keys(g.players || {}).length ? "void" : null;
  const v = parts.reduce((s, k) => s + (p[k] || 0), 0), line = parseFloat(it.line);
  if (v > line) return side === "over" ? "win" : "loss";
  if (!final) return null;
  if (v === line) return "push";
  return side === "under" ? "win" : "loss";
}
function gameResult(it) {
  const lg = LIVE.games[it.game_id];
  if (!lg || lg.status === 1) return null;
  const st = pickStatus(lg, it), t = st && st.txt;
  if (t === "Won" || t === "Covered" || t === "Hit") return "win";
  if (t === "Lost" || t === "Missed") return "loss";
  if (t === "Push") return "push";
  return null;
}
// profit on a $100 bet that wins at American odds like "−244" or "+120"
function winOn100(price) {
  const a = parseFloat(String(price || "").replace("−", "-").replace("+", ""));
  if (!isFinite(a) || a === 0) return 100 / 1.1;  // fall back to −110
  return a > 0 ? a : 10000 / -a;
}
function tallyOf(items, resultFn) {
  const t = { w: 0, l: 0, p: 0, pending: 0, staked: 0, profit: 0 };
  for (const it of items) {
    const r = resultFn(it);
    if (r === "win") { t.w++; t.staked += 100; t.profit += winOn100(it.price); }
    else if (r === "loss") { t.l++; t.staked += 100; t.profit -= 100; }
    else if (r === "push" || r === "void") t.p++;
    else t.pending++;
  }
  return t;
}
// fills el with "Top 3: 2-1, +$84 (+28%) · Top 10: ..." for tonight; hides it until a pick is decided
function tallyFill(el) {
  const items = el._items || [], fn = el._kind === "game" ? gameResult : propResult;
  const ns = [...new Set([3, 10].map((n) => Math.min(n, items.length)))].filter((n) => n > 0);
  const parts = ns.map((n) => [n, tallyOf(items.slice(0, n), fn)]);
  const any = parts.some(([, t]) => t.w + t.l + t.p);
  if (!any) { el.hidden = true; return; }
  const kids = ["Tonight with $100 on each pick: "];
  parts.forEach(([n, t], i) => {
    const roi = t.staked ? ` (${t.profit >= 0 ? "+" : "−"}${Math.abs(Math.round(t.profit / t.staked * 100))}%)` : "";
    if (i) kids.push(" · ");
    kids.push(h("b", {}, `Top ${n}:`), ` ${t.w}-${t.l}, `,
      h("em", { class: t.profit > 0 ? "pos" : t.profit < 0 ? "neg" : "" }, t.staked ? money(t.profit / 100) + roi : "$0"),
      t.p ? `, ${t.p} refunded` : "", t.pending ? `, ${t.pending} still going` : ", all settled");
  });
  el.replaceChildren(...kids);
  el.hidden = false;
}
function tallySet(el, items, kind) { el._items = items; el._kind = kind; tallyFill(el); }
LIVE.hooks.push(() => document.querySelectorAll(".tally").forEach(tallyFill));
