const KINDS = [["games", "Game picks"], ["props", "Player props"]];
const LISTS = [["likely", "Most likely"], ["value", "Best value"]];
const MARKETS = [["moneyline", "Moneyline"], ["spread", "Spread"], ["total", "Total"]];
const SCOPES = {
  games: [["top3", "Top 3 each day"], ["top10", "Top 10 each day"], ["all", "Every game"]],
  props: [["top3", "Top 3 each day"], ["top10", "Top 10 each day"], ["all", "Every prop"]],
};
const SCOPE_NOTE = {
  games: {
    top3: "Counting the top 3 picks each day across all bet types in Overall or within the selected bet type.",
    top10: "Counting the top 10 picks each day across all bet types in Overall or within the selected bet type.",
    all: "Counting a pick on every game in every bet type, including coin flips.",
  },
  props: {
    top3: "Counting the 3 most likely props every day: in Overall the top 3 of all props, in a stat tab the top 3 of that stat.",
    top10: "Counting the top 10 props every day, the list the site shows in each tab.",
    all: "Counting every priced prop where one side is at least 53% likely (No-lean coin flips are left out).",
  },
};
// game picks can be graded at sportsbook (ESPN) prices or re-graded at Polymarket's line and price
const PRICES = [["espn", "Record prices"], ["pm", "Polymarket"]];
const PROP_PRICES = [["espn", "DraftKings"], ["pm", "Polymarket"]];
const PM_SOURCES = {
  polymarket_intl_close: "international Polymarket (polymarket.com) closing prices, last price before tip + 1¢ plus the taker fee",
  polymarket_us_quote: "Polymarket US quotes saved before tip, at the ask plus an assumed taker fee",
};
let H, list = "likely", kind = "games", view = "overall", scope = "top3", price = "espn", dayList = [], dayIdx = 0;
const hasPm = () => !!(H[kind + (list === "value" ? "_value" : "") + "_pm"] || {}).views;
const usePm = () => price === "pm" && (kind === "props" || hasPm());
const SVGNS = "http://www.w3.org/2000/svg";
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  for (const kid of kids) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
const short = (iso) => niceDate(iso, { month: "short", day: "numeric" });
const shortY = (iso) => niceDate(iso, { month: "short", day: "numeric", year: "numeric" });
const sec = () => H[kind + (list === "value" ? "_value" : "") + (usePm() ? "_pm" : "")] || {};
const label = (k) => k === "overall" ? (kind === "games" ? "All game picks" : "All props")
  : kind === "games" ? Object.fromEntries(MARKETS)[k] : k === MAIN_PROPS_TAB[0] ? MAIN_PROPS_TAB[1] : (H.stat_names[k] || k);
const viewList = () => {
  const views = sec().views || {};
  const order = kind === "games" ? MARKETS.map(([k]) => k) : [MAIN_PROPS_TAB[0], ...Object.keys(H.stat_names)];
  const keys = [...new Set([...order, ...Object.keys(views)])].filter(k => k !== "overall" && Object.hasOwn(views, k));
  return [["overall", "Overall"], ...keys.map(k => [k, label(k)])];
};

function line(r) {
  const n = r.wins + r.losses;
  if (!n) return "No graded picks yet";
  const roi = r.roi === null ? "" : ` · ROI ${r.roi >= 0 ? "+" : "−"}${Math.abs(Math.round(r.roi * 1000) / 10)}%`;
  return `${Math.round(100 * r.wins / n)}% won · ${money(r.units)} at $100 a bet${roi}`;
}
function tile(title, r, opts = {}) {
  return h(opts.onclick ? "button" : "div", { class: "tile" + (opts.cls ? " " + opts.cls : ""), type: opts.onclick ? "button" : null, onclick: opts.onclick },
    h("span", {}, title), h("b", {}, r.wins + "–" + r.losses + (r.pushes ? "–" + r.pushes : "")), h("span", {}, line(r)));
}
function tiles() {
  const sm = sec().views[view][scope].summary;
  const seasons = Object.entries(sm.seasons).sort().map(([season, record]) => {
    const name = season === H.season || record.has_live ? season : `Replay ${season}`;
    return tile(`${name} · ${short(record.start)} to ${short(record.end)}`, record);
  });
  document.getElementById("tiles").replaceChildren(tile(`Overall · ${label(view)}`, sm.all, { cls: "main" }), ...seasons);
  const by = sm.by ? Object.entries(sm.by) : [];
  const order = kind === "games" ? MARKETS.map(([k]) => k) : Object.keys(H.stat_names);
  by.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  const byEl = document.getElementById("by");
  byEl.style.display = by.length ? "" : "none";
  document.getElementById("by-title").textContent = kind === "games" ? "By bet type" : "By stat";
  document.getElementById("by-tiles").replaceChildren(...by.map(([k, r]) =>
    tile(label(k), r, { cls: "small", onclick: () => { view = k; render(); } })));
  const mainProps = view === MAIN_PROPS_TAB[0];
  const mainScope = scope === "all" ? "Counting every eligible points, rebounds and assists pick."
    : `Counting the top ${scope === "top10" ? 10 : 3} picks each day across points, rebounds and assists.`;
  const replayNote = mainProps && scope !== "all" && sec().main_rank_from_graded
    ? " Older replays rank the combined list among graded props because their archives omit voided picks." : "";
  document.getElementById("scope-note").textContent = (list === "value" ? "Best value list: ranked by value (our chance × price − 1), only bets with positive value. " : "")
    + (list === "value" && kind === "games" ? "Spreads were taken off this list after Dec 22, 2026; earlier ones still count here. " : "")
    + (usePm() && kind === "props" && scope === "all" ? "Counting every saved Polymarket prop in the selected view." : mainProps ? mainScope + " Results are for individual bets." : SCOPE_NOTE[kind][scope])
    + (kind === "props" ? " Only picks with verified player results count toward the record." : "") + replayNote;
}

function chart() {
  const d = sec().views[view][scope].daily;
  const el = document.getElementById("chart");
  document.getElementById("live-legend").style.display = d.some(p => p.source === "live") ? "" : "none";
  if (!d.length) {
    el.replaceChildren(h("p", { class: "empty" }, "Nothing graded yet."));
    document.getElementById("chart-note").textContent = "";
    return;
  }
  const W = Math.max(300, el.clientWidth || 900), Ht = W < 500 ? 180 : 240, L = W < 500 ? 56 : 70, R = 12, T = 16, B = 30;
  const vals = d.flatMap(x => [x.cum, x.units, 0]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const y = v => T + (hi - v) / (hi - lo) * (Ht - T - B);
  const step = (W - L - R) / d.length, x = i => L + step * (i + 0.5), bw = Math.max(1.5, step * 0.55);
  const svg = s("svg", { viewBox: `0 0 ${W} ${Ht}`, width: "100%", height: Ht, role: "group",
    "aria-label": `${label(view)}: running total ${money(d[d.length - 1].cum)} after ${d.length} days` });
  d.forEach((p, i) => { if (p.source === "live") svg.append(s("rect", { x: x(i) - step / 2, y: T, width: step, height: Ht - T - B, fill: "#CCDACB", opacity: 0.6 })); });
  const multi = new Set(d.map(p => p.season)).size > 1;
  d.forEach((p, i) => {
    if (!multi || (i > 0 && p.season === d[i - 1].season)) return;
    const bx = i === 0 ? L : x(i) - step / 2;
    if (i > 0) svg.append(s("line", { x1: bx, x2: bx, y1: T - 4, y2: Ht - B, stroke: "#4F5A40", "stroke-width": 1.5, "stroke-dasharray": "5 4" }));
    svg.append(s("text", { x: bx + 6, y: T + 6, "font-size": 11, "font-weight": 600, fill: "#4F5A40" }, p.season));
  });
  for (const v of [hi - pad, 0, lo + pad].filter(v => v === 0 || Math.abs(y(v) - y(0)) > 16)) {
    svg.append(s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: v === 0 ? "#3D4F2A" : "#D6CDB0", "stroke-width": v === 0 ? 1.5 : 1, "stroke-dasharray": v === 0 ? "" : "4 4" }));
    svg.append(s("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end", "font-size": 12, fill: "#4F5A40" }, money(v)));
  }
  d.forEach((p, i) => {
    const top = Math.min(y(0), y(p.units)), ht = Math.max(1.5, Math.abs(y(p.units) - y(0)));
    const r = s("rect", { x: x(i) - bw / 2, y: top, width: bw, height: ht, rx: Math.min(2, bw / 2), fill: p.units >= 0 ? "#627A45" : "#C4AE80" });
    svg.append(r);
  });
  svg.append(s("polyline", { points: d.map((p, i) => `${x(i)},${y(p.cum)}`).join(" "), fill: "none", stroke: "#3D4F2A", "stroke-width": d.length > 60 ? 2.5 : 3, "stroke-linejoin": "round", "stroke-linecap": "round" }));
  if (d.length <= 60) d.forEach((p, i) => svg.append(s("circle", { cx: x(i), cy: y(p.cum), r: 3.5, fill: "#3D4F2A" })));
  const last = d[d.length - 1];
  svg.append(s("text", { x: Math.min(x(d.length - 1), W - R), y: Math.max(T + 12, Math.min(Ht - B - 6, y(last.cum) + (last.cum < 0 ? 22 : -14))), "text-anchor": "end", "font-size": 13, "font-weight": 600, fill: "#233019" }, money(last.cum)));
  for (const [i, anchor] of [[0, "start"], [d.length - 1, "end"]])
    svg.append(s("text", { x: i === 0 ? L : W - R, y: Ht - 8, "text-anchor": anchor, "font-size": 12, fill: "#4F5A40" }, shortY(d[i].date)));
  trackRecordInteraction(svg, s, d, {
    left: L, right: W - R, top: T, bottom: Ht - B, x, y,
    dateInput: document.getElementById("day-input"), heading: document.getElementById("day-title"),
    openDay: (date) => {
      dayIdx = dayList.indexOf(date);
      day();
    },
  });
  el.replaceChildren(svg);
  const wins = d.filter(p => p.units > 0).length;
  document.getElementById("chart-note").textContent = `${label(view)} · ${wins} of ${d.length} days were winners · $100 a bet · Select the chart to open a day`;
}

function badge(p) {
  if (p.grade_status === "void") return h("span", { class: "badge push" }, "Refunded");
  if (p.settlement_kind === "scalar") return h("span", { class: "badge push" }, "Fair settlement");
  if (p.grade_status) return h("span", { class: "badge push" }, p.grade_status === "pending" ? "Pending" : "No result");
  const res = p.push ? "push" : p.won ? "win" : "loss";
  return h("span", { class: "badge " + res }, res === "win" ? "Won" : res === "loss" ? "Lost" : "Push");
}
function wl(list) {
  const graded = list.filter(p => !p.grade_status);
  const rec = `${graded.filter(p => p.won && !p.push).length}–${graded.filter(p => !p.won && !p.push).length}`;
  const pending = list.filter(p => p.grade_status === "pending").length;
  const refunded = list.filter(p => p.grade_status === "void").length;
  const ungraded = list.length - graded.length - pending - refunded;
  const status = (pending ? ` · ${pending} pending` : "") + (refunded ? ` · ${refunded} refunded` : "") + (ungraded ? ` · ${ungraded} without results` : "");
  const bets = graded.filter(p => !p.push && p.pnl !== null && p.pnl !== undefined);
  if (!bets.length) return rec + status;
  const units = bets.reduce((s, p) => s + p.pnl, 0), roi = Math.round(units / bets.length * 100);
  return `${rec}, ${money(units)} (${roi >= 0 ? "+" : "−"}${Math.abs(roi)}% ROI)${status}`;
}
// "$100 on each pick · Top 3: 2–1, +$61 (+20% ROI) · Top 10: 6–4, −$34 (−3% ROI)" for a ranked list
function topLine(ranked) {
  const ns = [...new Set([3, 10].map(n => Math.min(n, ranked.length)))].filter(n => n > 0);
  return ns.length ? "$100 on each pick · " + ns.map(n => `Top ${n}: ${wl(ranked.slice(0, n))}`).join(" · ") : "";
}

function resultsTable(picks, describe) {
  if (!picks.length) return h("p", { class: "empty" }, "No graded picks for this view that day.");
  return h("table", { class: "results-table" },
    h("thead", {}, h("tr", {},
      h("th", { scope: "col" }, "Pick"),
      h("th", { scope: "col" }, "Result"),
      h("th", { scope: "col" }, "Return"))),
    h("tbody", {}, picks.map(p => h("tr", {},
      h("td", {}, describe(p)),
      h("td", {}, badge(p)),
      h("td", {}, p.pnl == null ? "–" : money(p.pnl))))));
}

function gameDay(picks) {
  const overall = view === "overall";
  const score = list === "value" ? "ev" : "model_prob";
  const top = overall
    ? picks.filter(p => p[score] != null).sort((a, b) =>
      a.rank_o != null && b.rank_o != null ? a.rank_o - b.rank_o : b[score] - a[score]).slice(0, 10)
    : picks.filter(p => p.market === view).slice(0, 10);
  const title = overall ? `Top ${top.length || 10} overall` : label(view);
  const marketNames = Object.fromEntries(MARKETS);
  document.getElementById("day-cols").className = "cols one";
  return [h("div", {}, h("h3", {}, title + " ", h("small", {}, topLine(top))),
    resultsTable(top, p =>
      h("div", { class: "pick" }, h("b", {}, p.pick + " · " + matchupLabel(p.game, p.tip), p.odds ? h("span", { class: "price" }, p.odds) : ""),
        h("span", {}, (overall ? marketNames[p.market] + " · " : "") + pct(p.model_prob) + " chance" + (list === "value" && p.ev !== null ? " · value " + Math.round(p.ev * 100) + "%" : "") + " · Final: " + (p.final || "–")
          + (p.price_source === "kalshi_t10_replay" ? " · Kalshi pregame replay · estimated fees" : p.price_source ? ` · ${p.price_source === "polymarket_us_quote" ? "Polymarket US" : "Polymarket intl close"} (book: ${p.espn_pick}${p.espn_odds ? " " + p.espn_odds : ""})` : "")
          + (p.settlement_disagreement ? " · Exchange settlement differs from recorded box score" : "")))))];
}

function propDay(picks) {
  const overall = view === "overall";
  const mainProps = view === MAIN_PROPS_TAB[0];
  const top = overall ? picks.filter(p => p.rank_o <= 10).sort((a, b) => a.rank_o - b.rank_o)
    : mainProps ? picks.filter(p => p.rank_main != null && p.rank_main <= 10).sort((a, b) => a.rank_main - b.rank_main)
    : picks.filter(p => p.stat === view && p.rank_s <= 10).sort((a, b) => a.rank_s - b.rank_s);
  document.getElementById("day-cols").className = "cols one";
  const title = `Top ${top.length || 10} ` + (overall ? "props" : label(view).toLowerCase() + " props");
  return [h("div", {}, h("h3", {}, title + " ", h("small", {}, topLine(top))),
    resultsTable(top, p =>
      h("div", { class: "pick" }, h("b", {}, `${p.player} ${p.pick} ${(H.stat_names[p.stat] || p.stat).toLowerCase()}`, p.odds ? h("span", { class: "price" }, p.odds) : ""),
        h("span", {}, `${matchupLabel(propMatchup(p.game, p.team), p.tip)} · ${pct(p.prob)} chance${list === "value" && p.ev !== null ? " · value " + Math.round(p.ev * 100) + "%" : ""}${p.actual == null ? "" : " · had " + p.actual}${p.price_source === "kalshi_t10_replay" ? " · Kalshi pregame replay · estimated fees" : ""}${p.settlement_disagreement ? " · Exchange settlement differs from recorded box score" : ""}`))))];
}

// Daily picks live in one file per season and section, loaded the first time one of its days is opened.
const dayFiles = {};
const seasonOf = (iso) => {
  const y = Number(iso.slice(0, 4)) - (iso.slice(5, 7) < "08" ? 1 : 0);
  return `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
};
function loadDays(iso) {
  const key = kind + (list === "value" ? "_value" : "") + (usePm() ? "_pm" : "");
  const name = `history_days/${seasonOf(iso)}_${key}.json`;
  if (!dayFiles[name]) dayFiles[name] = load(name).catch(e => { delete dayFiles[name]; throw e; });
  return dayFiles[name];
}
let dayRequest = 0;
async function day() {
  const iso = dayList[dayIdx], request = ++dayRequest;
  document.getElementById("day-title").textContent = niceDate(iso);
  document.getElementById("day-input").value = iso;
  document.getElementById("day-input").min = dayList[0];
  document.getElementById("day-input").max = dayList[dayList.length - 1];
  document.getElementById("prev").disabled = dayIdx === 0;
  document.getElementById("next").disabled = dayIdx === dayList.length - 1;
  let picks;
  if (sec().days) picks = sec().days[iso] || [];
  else {
    const cols = document.getElementById("day-cols"), note = document.getElementById("day-note");
    note.textContent = "";
    cols.replaceChildren(h("p", { class: "empty" }, "Loading picks…"));
    try {
      picks = (await loadDays(iso))[iso] || [];
    } catch (e) {
      console.error(e);
      if (request === dayRequest) cols.replaceChildren(h("p", { class: "empty" }, "Couldn't load this day's picks. Select the day again to retry."));
      return;
    }
    if (request !== dayRequest) return;  // another day or tab was opened while this one loaded
  }
  const live = picks.some(p => p.source === "live");
  const what = kind === "games" ? (view === "overall" ? "Top picks across moneylines, spreads, and totals, with final scores." : "Top 10 with the final score.")
    : (list === "value" ? "Ranked by value" : "Ranked by our chance") + ", with player totals as results are verified.";
  document.getElementById("day-note").textContent = (live ? "Live picks, posted before tip-off." : "Replay: what the model would have picked that day.") + " " + what;
  if (picks.some(p => p.history_only)) document.getElementById("day-note").textContent = "Kalshi historical replay using earlier-fitted forecasts and pregame T-10 quotes. Hypothetical fills with estimated taker fees; these picks were not published live.";
  document.getElementById("day-cols").replaceChildren(...(kind === "games" ? gameDay(picks) : propDay(picks)));
}

function lead() {
  const x = sec();
  document.getElementById("h-kicker").textContent = kind === "games"
    ? `${shortY(x.start)} to ${shortY(x.end)} · ${x.games} games`
    : `${x.props.toLocaleString("en-US")} graded props · ${usePm() ? "Polymarket prices" : x.kalshi_replay ? "Sportsbook + Kalshi replay prices" : "DraftKings lines"}`;
  document.getElementById("h-dek").textContent = kind === "games"
    ? (x.first_live
      ? `Picks before ${short(x.first_live)} are a replay using pregame data. From then on, the record grades picks posted before tip-off.`
      : "The record so far is a replay using pregame data. Live picks will appear as they are graded.")
    : (x.replay_seasons.length
      ? `The replay covers ${x.replay_seasons.map(r => `${r.season} (${short(r.start)} to ${shortY(r.end)}, ${r.lines})`).join(" and ")}. `
      : "")
      + (x.first_live ? `From ${short(x.first_live)} on, the record grades the props the site showed before tip-off.` : "Live props will appear as they are graded.");
  if (usePm() && kind === "props") {
    document.getElementById("h-dek").textContent = "Polymarket props ranked from saved pre-tip quotes, graded against verified player results. Returns use the saved ask price, before fees. Only dates with saved Polymarket quotes are included.";
  } else if (usePm()) {
    const used = Object.keys(x.price_sources || {}).map(k => PM_SOURCES[k] || k).join("; ");
    document.getElementById("h-dek").textContent += ` Polymarket view: the same picks, graded at Polymarket's own line and price using ${used}. Picks without a Polymarket price are left out. Polymarket US is a separate venue whose prices can differ.`;
  }
  if (x.kalshi_replay) document.getElementById("h-dek").textContent += " " + x.kalshi_replay.note;
}

function render() {
  const x = sec();
  tabs(document.getElementById("kind-tabs"), KINDS, kind, (k) => {
    kind = k; view = "overall";
    list = "likely";
    scope = "top3";
    render();
  });
  tabs(document.getElementById("list-tabs"), LISTS, list, (k) => { list = k; render(); });
  const priceTabs = document.getElementById("price-tabs");
  priceTabs.hidden = kind !== "props" && !hasPm();
  if (!priceTabs.hidden) tabs(priceTabs, kind === "props" ? PROP_PRICES : PRICES, price, (k) => { price = k; render(); });
  for (const id of ["record", "chart-section", "day-section"]) {
    document.getElementById(id).hidden = !x.views;
  }
  if (!x.views) {
    document.getElementById("h-kicker").textContent = "No graded picks yet.";
    document.getElementById("h-dek").textContent = usePm() && kind === "props" ? "No saved Polymarket props for this list yet. Select DraftKings to see its track record." : "";
    try { history.replaceState(null, "", `#${kind}/${view}/${scope}/${list}` + (usePm() ? "/pm" : "")); } catch (e) { /* file:// */ }
    return;
  }
  if (!x.views[view]) view = "overall";
  tabs(document.getElementById("view-tabs"), viewList(), view, (k) => { view = k; render(); });
  tabs(document.getElementById("scope-tabs"), SCOPES[kind], scope, (k) => { scope = k; render(); });
  const keep = dayList[dayIdx];
  dayList = x.dates || Object.keys(x.days).sort();
  dayIdx = dayList.includes(keep) ? dayList.indexOf(keep) : dayList.length - 1;
  lead(); tiles(); chart();
  document.getElementById("day-section").hidden = !dayList.length;
  if (dayList.length) day();
  try { history.replaceState(null, "", `#${kind}/${view}/${scope}/${list}` + (usePm() ? "/pm" : "")); } catch (e) { /* file:// */ }
}

load("history.json").then(d => {
  H = d;
  const [k, v, sc, ls, pr] = location.hash.slice(1).split("/");
  if (ls === "value") list = "value";
  if (pr === "pm") price = "pm";
  if (KINDS.some(([key]) => key === k) && H[k] && H[k].views) kind = k;
  if (v && sec().views && sec().views[v]) view = v;
  if (SCOPES[kind].some(([x]) => x === sc)) scope = sc;
  if (!sec().views && H.props && H.props.views) kind = "props";
  render();
  let rt; window.addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(() => { if (sec().views) chart(); }, 150);
  });
  document.getElementById("prev").onclick = () => { dayIdx--; day(); };
  document.getElementById("next").onclick = () => { dayIdx++; day(); };
  document.getElementById("day-input").onchange = (e) => {
    e.target.blur();
    const i = dayList.indexOf(e.target.value); if (i >= 0) { dayIdx = i; day(); }
  };
}).catch((e) => { console.error(e); document.getElementById("h-kicker").textContent = "Couldn't load the track record. Try refreshing."; });
