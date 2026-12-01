// Live game view on the Games & players page: score by quarter, box score with our prop lines,
// and play-by-play that flags the play where a player goes over one of our lines.
// Needs common.js, live.js and lookup.js's `data` / `statNames`.
const STAT_ABBR = { pts: "PTS", reb: "REB", ast: "AST", fg3m: "3PM", pra: "PRA", pr: "P+R", pa: "P+A", ra: "R+A", stl: "STL", blk: "BLK" };
const GV = { gid: null, g: null, tab: "box", only: false, q: "all", timer: null, busy: false };
const qName = (q) => q <= 4 ? ["1st", "2nd", "3rd", "4th"][q - 1] : q === 5 ? "OT" : `OT${q - 4}`;

// who was on the court: starters, then every substitution (ESPN logs the ones between quarters too).
// Returns seconds played and +/- per player per period. Free throws count for the lineup on the
// floor at the foul (subs made before the free throws take effect after them), like the official box.
const clockSecs = (c) => { const t = String(c || "0"); if (t.includes(":")) { const [m, x] = t.split(":"); return +m * 60 + +x; } return +t || 0; };
function onCourt(g) {
  const team = {}, home = (g.teams.find((t) => t.side === "home") || {}).id;
  let on = new Set();
  for (const t of g.box) for (const p of t.players) { team[p.id] = t.id; if (p.starter) on.add(p.id); }
  const secs = {}, pm = {};
  const add = (o, id, q, n) => { ((o[id] = o[id] || {})[q] = (o[id][q] || 0) + n); };
  const nper = Math.max(0, ...g.plays.map((p) => p.p || 0));
  for (let q = 1; q <= nper; q++) {
    let pp = g.plays.filter((p) => p.p === q);
    // move subs that come between a foul and its free throws to after the free throws
    const out = [];
    for (let i = 0; i < pp.length;) {
      let j = i; while (j < pp.length && pp[j].c === pp[i].c) j++;
      let grp = pp.slice(i, j);
      const lastFt = grp.map((x) => x.pa === 1).lastIndexOf(true);
      if (lastFt > 0) grp = [...grp.slice(0, lastFt + 1).filter((x) => x.sd !== "Substitution"),
        ...grp.slice(0, lastFt).filter((x) => x.sd === "Substitution"), ...grp.slice(lastFt + 1)];
      out.push(...grp); i = j;
    }
    pp = out;
    // if the logged subs don't fit the lineup we carried over, rebuild who started the period
    { const test = new Set(on); let ok = true;
      for (const p of pp) if (p.sd === "Substitution" && p.a[1]) { if (!test.has(p.a[1])) { ok = false; break; } test.delete(p.a[1]); test.add(p.a[0]); }
      if (!ok) {
        const seen = [], subIn = new Set();
        for (const p of pp) {
          if (p.sd === "Substitution") { if (p.a[1] && !subIn.has(p.a[1]) && !seen.includes(p.a[1])) seen.push(p.a[1]); if (p.a[0]) subIn.add(p.a[0]); }
          else for (const x of p.a || []) if (x && team[x] && !subIn.has(x) && !seen.includes(x)) seen.push(x);
        }
        const next = new Set();
        for (const tid of new Set(Object.values(team))) {
          const s = seen.filter((x) => team[x] === tid).slice(0, 5);
          for (const x of on) if (s.length < 5 && team[x] === tid && !s.includes(x) && !subIn.has(x)) s.push(x);
          s.forEach((x) => next.add(x));
        }
        on = next;
      } }
    let last = q <= 4 ? 720 : 300;
    for (const p of pp) {
      const t = clockSecs(p.c);
      for (const x of on) add(secs, x, q, last - t);
      last = t;
      if (p.sv) for (const x of on) add(pm, x, q, (team[x] === p.tm ? 1 : -1) * p.sv);
      if (p.sd === "Substitution" && p.a[0]) { on.delete(p.a[1]); on.add(p.a[0]); }
    }
    if (q < nper || g.status === 3) for (const x of on) add(secs, x, q, last);
  }
  return { secs, pm };
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`.replace(/:60$/, ":59");

// one quarter's box score, rebuilt from the plays and the lineups
function quarterBox(g, q) {
  const t = {};
  const add = (id, k, n = 1) => { (t[id] = t[id] || { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, to: 0, pf: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0 })[k] += n; };
  for (const p of g.plays) {
    if (p.p !== q) continue;
    const a = p.a || [], txt = p.t || "";
    for (const [id, k, n] of PLAY_ADDS(p)) if (k !== "fg3m") add(id, k, n);
    if (!a[0]) continue;
    if (p.pa === 1) { add(a[0], "fta"); if (p.sv > 0) add(a[0], "ftm"); }
    else if (p.pa === 2 || p.pa === 3) {
      add(a[0], "fga"); if (p.sv > 0) add(a[0], "fgm");
      if (p.pa === 3) { add(a[0], "tpa"); if (p.sv > 0) add(a[0], "tpm"); }
    }
    if (p.sd === "Turnover") add(a[0], "to");
    if (p.sd === "Foul" && !/technical/i.test(txt)) add(a[0], "pf");
  }
  const oc = onCourt(g), st = {};
  const ids = new Set([...Object.keys(t), ...Object.keys(oc.secs).filter((id) => (oc.secs[id][q] || 0) > 0)]);
  for (const id of ids) {
    const x = t[id] || { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, to: 0, pf: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0 };
    const sec = (oc.secs[id] || {})[q] || 0;
    st[id] = { min: sec ? mmss(sec) : "0:00", pts: x.pts, reb: x.reb, ast: x.ast, tp: `${x.tpm}-${x.tpa}`,
      stl: x.stl, blk: x.blk, to: x.to, pf: x.pf, fg: `${x.fgm}-${x.fga}`, ft: `${x.ftm}-${x.fta}`, pm: (oc.pm[id] || {})[q] || 0 };
  }
  return st;
}
const ZERO_Q = { min: "0:00", pts: 0, reb: 0, ast: 0, tp: "0-0", stl: 0, blk: 0, to: 0, pf: 0, fg: "0-0", ft: "0-0", pm: 0 };

function gvStart(gid) {
  if (GV.gid !== gid) { GV.gid = gid; GV.g = null; GV.only = false; }
  if (GV.g) gvRender();
  gvPoll();
}
function gvRoot() { const el = document.getElementById("live-game"); return el && el.dataset.g === GV.gid ? el : null; }

async function gvPoll() {
  clearTimeout(GV.timer);
  const root = gvRoot();
  if (!root) return;                                   // user left this game
  const lg = LIVE.games[GV.gid];
  if (!lg || lg.status === 1 || !lg.event) { root.hidden = true; return; }   // not started (or no live data yet)
  let wait = 15000;
  if (document.visibilityState === "visible" && !GV.busy) {
    GV.busy = true;
    try {
      const r = await fetch("api/game?event=" + lg.event);
      if (r.ok) { GV.g = await r.json(); gvRender(); if (GV.g.status === 3) wait = 0; }
      else { wait = 30000; liveNote("The live box score is unavailable right now. Our picks for this game are unaffected."); }
    } catch (e) { console.warn("live game", e); wait = 30000; liveNote("The live box score is unavailable right now. Our picks for this game are unaffected."); }
    GV.busy = false;
  }
  if (wait) GV.timer = setTimeout(gvPoll, wait);
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && gvRoot()) gvPoll(); });

// our lines in this game, by our player id
function gvLines() {
  const by = {};
  for (const pl of data.players.filter((p) => p.game_id === GV.gid)) by[pl.id] = pl;
  return by;
}
const ourId = (espn) => (LIVE.map && LIVE.map.athletes[espn]) || null;
const pickSide = (d) => d.lean !== false && d.pick ? (/^over/i.test(d.pick) ? "over" : "under") : "";

function lineState(v, d, final) {
  const side = pickSide(d);
  if (side && v > d.line) return side === "over" ? ["Hit", "pos"] : ["Lost", "neg"];
  if (side && final) return side === "under" ? ["Hit", "pos"] : ["Missed", "neg"];
  if (!side && final) return [v > d.line ? "Went over" : "Stayed under", ""];
  return [`${v} of ${d.line}`, ""];
}
const statOf = (st, key) => {
  const v = { pts: st.pts, reb: st.reb, ast: st.ast, fg3m: parseInt(st.tp) || 0, stl: st.stl, blk: st.blk };
  v.pra = v.pts + v.reb + v.ast; v.pr = v.pts + v.reb; v.pa = v.pts + v.ast; v.ra = v.reb + v.ast;
  return v[key] || 0;
};

function chip(d, v, final, dnp) {
  const side = pickSide(d);
  const [txt, cls] = dnp ? ["Void, didn't play", ""] : lineState(v, d, final);  // a DNP prop is voided, never a win or loss
  const label = `${STAT_ABBR[d.stat] || d.stat} ${side ? (side === "over" ? "O " : "U ") : ""}${d.line}`;
  return h("span", { class: "chip " + cls + (side ? "" : " nolean"), title: side ? `Our pick: ${d.pick} ${statNames[d.stat]}` : "No lean on this line" },
    cls ? h("span", { class: "mark", "aria-hidden": "true" }, cls === "pos" ? "✓" : "✗") : null, h("b", {}, label), " " + txt);
}

function gvHeader(g) {
  const away = g.teams.find((t) => t.side === "away"), home = g.teams.find((t) => t.side === "home");
  const n = Math.max(4, away.lines.length, home.lines.length);
  const qs = [...Array(n).keys()].map((i) => i < 4 ? "Q" + (i + 1) : "OT" + (n > 5 ? i - 3 : ""));
  const row = (t) => h("tr", { class: t.score > (t === away ? home : away).score ? "ahead" : "" },
    h("th", {}, ourTeam(t.abbr)), ...qs.map((_, i) => h("td", {}, t.lines[i] ?? "")), h("td", { class: "tot" }, t.score));
  const gm = data.games.find((x) => x.game_id === GV.gid);
  const picks = (gm ? gm.sides : []).filter((s) => s.likely).map((s) => {
    const st = pickStatus({ status: g.status, home_pts: home.score, away_pts: away.score }, s);
    return h("span", { class: "chip " + (st ? st.cls : "") }, h("b", {}, s.short), " " + (st ? st.txt : ""));
  });
  return [
    h("div", { class: "lg-top" },
      h("span", { class: "lg-status" + (g.status === 2 ? " on" : "") }, g.status === 3 ? "Final" : g.text),
      h("div", { class: "tscroll" }, h("table", { class: "lines" },
        h("thead", {}, h("tr", {}, h("th", {}, ""), ...qs.map((q) => h("th", {}, q)), h("th", {}, "T"))),
        h("tbody", {}, row(away), row(home))))),
    picks.length ? h("p", { class: "lg-picks" }, h("span", { class: "note" }, "Our game picks: "), ...picks) : null];
}

const BOX_COLS = [["min", "MIN"], ["pts", "PTS"], ["reb", "REB"], ["ast", "AST"], ["tp", "3PT"], ["stl", "STL"], ["blk", "BLK"],
  ["to", "TO"], ["pf", "PF"], ["fg", "FG"], ["ft", "FT"], ["pm", "+/-"]];
function gvBox(g) {
  const lines = gvLines(), final = g.status === 3;
  const order = ["away", "home"].map((side) => g.teams.find((t) => t.side === side));
  const qb = GV.q === "all" ? null : quarterBox(g, GV.q);
  return order.map((t) => {
    const tb = g.box.find((b) => b.id === t.id) || { players: [] };
    const rows = tb.players.map((p) => {
      const pl = lines[ourId(p.id)];
      const shown = qb ? (qb[p.id] || ZERO_Q) : p.st;
      const chips = pl ? pl.props.filter((d) => pickSide(d)).map((d) => chip(d, statOf(p.st, d.stat), final, p.dnp)) : [];  // our picks only; no-lean lines stay on the player page
      const name = h("th", { class: "pname" },
        pl ? h("a", { href: "#player=" + pl.id, class: "plain" }, p.short || p.name) : (p.short || p.name),
        p.starter ? h("span", { class: "pos" }, p.pos || "") : null,
        chips.length ? h("div", { class: "chips" }, ...chips) : null);
      if (p.dnp) return h("tr", { class: "dnp" + (pl ? " ours" : "") }, name, h("td", { colspan: BOX_COLS.length, class: "dnp-why" }, "Did not play" + (p.out ? " · " + p.out.toLowerCase() : "")));
      return h("tr", { class: pl ? "ours" : "" }, name, ...BOX_COLS.map(([k]) => h("td", { class: k === "pts" ? "pts" : "" },
        k === "pm" && shown.pm > 0 ? "+" + shown.pm : shown[k] ?? "")));
    });
    return h("div", { class: "boxteam" }, h("h3", {}, t.name,
      h("span", { class: "note" }, qb ? ` · ${t.lines[GV.q - 1] ?? 0} in the ${qName(GV.q)}` : " · " + t.score)),
      h("div", { class: "tscroll" }, h("table", { class: "box" },
        h("thead", {}, h("tr", {}, h("th", { class: "pname" }, "Player"), ...BOX_COLS.map(([, l]) => h("th", {}, l)))),
        h("tbody", {}, ...rows))));
  }).concat(h("p", { class: "note" }, (qb ? `Stats from the ${qName(GV.q)} only, counted from the play-by-play. Minutes and +/- come from tracking every substitution. Pick status is for the whole game so far. `
    : "") + "Under each player: our prop picks and how they stand. Lines where we have no lean are left out."));
}

// walk the plays in order, keeping each player's running stats, and note the play where a line is crossed
const PLAY_ADDS = (p) => {
  const a = p.a || [], t = p.t || "", out = [];
  if (p.sv > 0 && a[0]) { out.push([a[0], "pts", p.sv]); if (p.sv === 3) out.push([a[0], "fg3m", 1]); if (p.sv >= 2 && a[1] && /assist/i.test(t)) out.push([a[1], "ast", 1]); }
  if (p.sd === "Rebound" && a[0]) out.push([a[0], "reb", 1]);
  if (/steal/i.test(t) && a[1]) out.push([a[1], "stl", 1]);
  if (/block/i.test(t) && a[1]) out.push([a[1], "blk", 1]);
  return out;
};
const COMBO = { pra: ["pts", "reb", "ast"], pr: ["pts", "reb"], pa: ["pts", "ast"], ra: ["reb", "ast"] };
function gvFlags(g) {
  const lines = gvLines(), run = {}, flags = {}, last = {}, lastAny = {};
  const val = (id, k) => (COMBO[k] || [k]).reduce((s, x) => s + ((run[id] || {})[x] || 0), 0);
  for (const p of g.plays) {
    for (const id of p.a || []) if (id) lastAny[id] = p.s;
    const adds = PLAY_ADDS(p);
    if (!adds.length) continue;
    for (const [id, k] of adds) (last[id] = last[id] || {})[k] = p.s;
    const ids = [...new Set(adds.map(([id]) => id))];
    const before = {};
    for (const id of ids) { const pl = lines[ourId(id)]; if (pl) for (const d of pl.props) before[id + d.stat + d.line] = val(id, d.stat); }
    for (const [id, k, n] of adds) { run[id] = run[id] || {}; run[id][k] = (run[id][k] || 0) + n; }
    for (const id of ids) {
      const pl = lines[ourId(id)];
      if (!pl) continue;
      for (const d of pl.props) {
        const side = pickSide(d);
        if (!side) continue;                                          // only lines where we have a pick
        const b = before[id + d.stat + d.line], v = val(id, d.stat);
        if (b <= d.line && v > d.line) (flags[p.s] = flags[p.s] || []).push({ pl, d, v, side });
      }
    }
  }
  // after the final: put "our Under hit" on the player's last play that counted toward that stat
  // (or his last play of any kind if he never got one)
  if (g.status === 3) {
    const espnOf = {};
    for (const id of Object.keys(lastAny)) { const o = ourId(id); if (o) espnOf[o] = id; }
    for (const pl of Object.values(lines)) {
      const id = espnOf[pl.id];
      if (!id) continue;
      for (const d of pl.props) {
        if (pickSide(d) !== "under") continue;
        const v = val(id, d.stat);
        if (v > d.line) continue;
        const seqs = (COMBO[d.stat] || [d.stat]).map((k) => (last[id] || {})[k]).filter((x) => x !== undefined);
        const at = seqs.length ? Math.max(...seqs) : lastAny[id];
        if (at !== undefined) (flags[at] = flags[at] || []).push({ pl, d, v, side: "under", held: true });
      }
    }
  }
  return flags;
}

function gvPlays(g) {
  const flags = gvFlags(g), lines = gvLines(), final = g.status === 3;
  const abbr = Object.fromEntries(g.teams.map((t) => [t.id, ourTeam(t.abbr)]));
  const away = g.teams.find((t) => t.side === "away"), home = g.teams.find((t) => t.side === "home");
  const ours = (p) => (p.a || []).some((id) => lines[ourId(id)]);
  const kids = [h("label", { class: "only" }, h("input", { type: "checkbox", checked: GV.only ? "" : null,
    onchange: (e) => { GV.only = e.target.checked; gvRender(); } }), " Only plays by players we have lines on")];
  if (final) {
    const unders = [];
    for (const pl of Object.values(lines)) for (const d of pl.props) {
      if (pickSide(d) !== "under") continue;
      const bp = g.box.flatMap((t) => t.players).find((p) => String(ourId(p.id)) === String(pl.id));
      if (bp && !bp.dnp && statOf(bp.st, d.stat) <= d.line) unders.push(`${pl.name} under ${d.line} ${statNames[d.stat].toLowerCase()} (${statOf(bp.st, d.stat)})`);
    }
    if (unders.length) kids.push(h("p", { class: "flag pos" }, "Final · our unders that hit: " + unders.join(", ") + "."));
  }
  let lastQ = null;
  const list = [];
  for (const p of [...g.plays].reverse()) {
    if (GV.only && !ours(p) && !flags[p.s]) continue;
    if (GV.q !== "all" && p.p !== GV.q) continue;
    if (p.p !== lastQ) { lastQ = p.p; list.push(h("li", { class: "qhead" }, p.p <= 4 ? `Quarter ${p.p}` : `Overtime ${p.p - 4}`)); }
    const f = (flags[p.s] || []).map(({ pl, d, v, side, held }) => h("span", { class: "flag " + (side === "over" || held ? "pos" : "neg") },
      held ? `✓ Final: ${pl.name} finished with ${v} ${statNames[d.stat].toLowerCase()}, under ${d.line}. Our Under hit.`
      : side === "over" ? `✓ ${pl.name} goes over ${d.line} ${statNames[d.stat].toLowerCase()} (${v}). Our Over hits.`
        : `✗ ${pl.name} goes over ${d.line} ${statNames[d.stat].toLowerCase()} (${v}). Our Under loses.`));
    list.push(h("li", { class: (p.sv ? "score" : "") + (f.length ? " flagged" : "") },
      h("span", { class: "clk" }, p.c || ""), h("span", { class: "tm" }, abbr[p.tm] || ""),
      h("span", { class: "txt" }, p.t || p.sd, ...f),
      h("span", { class: "sc" }, p.sv ? `${p.as}-${p.hs}` : "")));
  }
  if (!list.length) list.push(h("li", { class: "empty" }, "No plays yet."));
  kids.push(h("p", { class: "note" }, `Newest first. Score is ${ourTeam(away.abbr)}-${ourTeam(home.abbr)}.`));
  kids.push(h("ol", { class: "pbp" }, ...list));
  return kids;
}

function gvRender() {
  const root = gvRoot(), g = GV.g;
  if (!root || !g) return;
  const y = window.scrollY;
  // keep the play-by-play scroll position when new plays arrive (newest are added on top)
  const oldList = root.querySelector("ol.pbp"), view = `${GV.tab}|${GV.q}|${GV.only}`;
  const keep = oldList && GV.pbpView === view && oldList.scrollTop > 0 ? { top: oldList.scrollTop, h: oldList.scrollHeight } : null;
  GV.pbpView = view;
  const tabsEl = h("div", { class: "tabs", role: "tablist" });
  tabs(tabsEl, [["box", "Box score"], ["pbp", "Play-by-play"]], GV.tab, (k) => { GV.tab = k; gvRender(); });
  const nq = Math.max(g.period || 0, ...g.plays.map((p) => p.p || 0), ...g.teams.map((t) => t.lines.length));
  if (GV.q !== "all" && GV.q > nq) GV.q = "all";
  const qEl = h("div", { class: "tabs", role: "tablist", "aria-label": "Quarter" });
  tabs(qEl, [["all", "Full game"], ...[...Array(nq).keys()].map((i) => [i + 1, qName(i + 1)])], GV.q, (k) => { GV.q = k; gvRender(); });
  root.replaceChildren(...gvHeader(g), tabsEl, qEl, ...(GV.tab === "box" ? gvBox(g) : gvPlays(g)),
    h("p", { class: "note" }, g.status === 2 ? "Updates every 15 seconds while this page is open." : ""));
  root.hidden = false;
  const newList = keep && root.querySelector("ol.pbp");
  if (newList) newList.scrollTop = keep.top + (newList.scrollHeight - keep.h);
  window.scrollTo(0, y);
}
