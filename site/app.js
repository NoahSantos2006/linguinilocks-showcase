const LISTS = [["likely", "Most likely"], ["value", "Best value"]];
const GAME_TABS = [["overall", "Overall"], ["moneyline", "Moneyline"], ["spread", "Spread"], ["total", "Total"]];
const VALUE_GAME_TABS = GAME_TABS.filter(([k]) => k !== "spread");  // spreads are left off Best value
const GAME_NOTES = {
  likely: {
    overall: "The picks most likely to hit across moneylines, spreads and totals.",
    moneyline: "Who wins the game, ranked by our chance.",
    spread: "Who covers the spread, ranked by our chance. Spreads are built to be close to 50/50, so even our best are only a little better than a coin flip.",
    total: "Over or under the combined score, ranked by our chance. Like spreads, totals are close to 50/50 by design.",
  },
  value: {
    overall: "Bets where our chance beats the price the most, across moneylines and totals. These hit less often but pay more when they do.",
    moneyline: "Moneylines where our chance beats the odds the most, often underdogs.",
    total: "Totals where our chance beats the −110 price the most.",
  },
};
const LIST_NOTE = {
  likely: "Ranked by our chance to hit.",
  value: "Ranked by value: what a $100 bet returns on average if our chance is right. Only bets with positive value are listed.",
};
function trackLine(t, n) {
  if (!t) return "";
  const keys = Object.keys(t).map(Number).filter(k => k <= Math.max(n, 1)).sort((a, b) => b - a);
  const k = keys.length ? keys[0] : null;
  if (!k) return "";
  const v = t[String(k)];
  return ` In past seasons the daily top ${k} here hit ${Math.round(v.hit * 100)}% and returned ${v.roi >= 0 ? "+" : "−"}${Math.abs(v.roi * 100).toFixed(1)}% on money bet.`;
}
const signed = (x, unit) => { const v = Math.round(x * 100); return (v >= 0 ? "+" : "−") + Math.abs(v) + unit; };  // no "−0"
let data, list = "likely", gameTab = "overall", propTab = "overall";
let playerRecords = null, playerRecordsFailed = false;

function modelRecord(p) {
  const key = (p.player || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  if (!playerRecords) return h("span", { class: "player-record" }, playerRecordsFailed ? "Model record unavailable" : "Loading model record…");
  const record = playerRecords.players[key];
  if (!record) return h("span", { class: "player-record" }, "Model top 10 · No settled picks before today");
  const text = (r) => `${r.wins}–${r.losses}${r.pushes ? `–${r.pushes}P` : ""}`;
  const all = record.all;
  const n = all.wins + all.losses;
  const side = (p.pick || "").split(" ")[0].toLowerCase();
  const prop = record.props[`${p.market}:${side}`];
  const label = source === "pm" && !p.qualified_rules ? "Model top 10 (DraftKings)" : "Model top 10";
  const detail = h("details", { class: "player-record" },
    h("summary", {}, `${label}: ${text(all)}${all.hit === null ? "" : ` · ${Math.round(all.hit * 100)}% hit`}${n < 20 ? " · Small sample" : ""}`),
    h("span", { class: "player-record-detail" }, `All prop types · ${n} decided picks across ${all.days} days. Live: ${text(record.live)}. Historical replay: ${text(record.replay)}.`),
    h("span", { class: "player-record-detail" }, prop
      ? `This prop (${p.stat.toLowerCase()}, ${side}): ${text(prop)}${prop.hit === null ? "" : ` · ${Math.round(prop.hit * 100)}% hit`}.`
      : `This prop (${p.stat.toLowerCase()}, ${side}): no settled top-10 picks.`),
    h("span", { class: "player-record-detail" }, `Before ${playerRecords.before}. Top 10 in either list or any prop tab; matching bets count once. Pushes excluded from hit rate.`));
  return detail;
}
// Odds source: DraftKings (the model's own board) or Polymarket (same picks, Polymarket prices)
const SOURCES = [["dk", "DraftKings"], ["pm", "Polymarket"]];
const PM_TOP = { games: 10, props: 10 };
let source = "dk", pm = null, pmFailed = false;
const cents = (x) => Math.round(x * 100) + "\u00a2";

function loadPolymarket() {
  return load("polymarket.json").then((d) => { pm = d; pmFailed = false; }).catch((e) => { console.error(e); pmFailed = true; });
}

// Rank Polymarket rows the same way as the main lists: by our chance, or by value at Polymarket's price
function pmRanked(rows, n) {
  const kept = list === "value" ? rows.filter((r) => r.ev > 0).sort((a, b) => b.ev - a.ev)
    : rows.slice().sort((a, b) => b.model_prob - a.model_prob || b.edge - a.edge);
  return kept.slice(0, n).map((r, i) => ({ ...r, rank: i + 1, book_prob: r.pm_prob, price: cents(r.buy) }));
}

function pmGames() {
  const rows = (pm?.games || []).filter((r) => (gameTab === "overall" || r.market === gameTab) && !(list === "value" && r.market === "spread"))
    .map((r) => ({ ...r, why: `We give it ${pct(r.model_prob)}. Polymarket has ${pct(r.pm_prob)}.` }));
  return pmRanked(rows, PM_TOP.games);
}

function pmProps() {
  const main = ["pts", "reb", "ast"];
  const rows = (pm?.props || []).filter((r) => propTab === "overall" || r.stat === propTab
    || (propTab === MAIN_PROPS_TAB[0] && main.includes(r.stat)))
    .map((r) => ({ ...r, market: r.stat, stat: data.stat_names?.[r.stat] || r.stat }));
  return pmRanked(rows, PM_TOP.props);
}

function pmNote(n, what) {
  if (pmFailed || pm?.error) return "Polymarket prices aren't available right now. Try again later.";
  if (!pm) return "Loading Polymarket prices…";
  const at = pm.updated ? " Prices as of " + new Date(pm.updated).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) + "." : "";
  return n ? `Top ${n} ${what} on Polymarket, ${list === "value" ? "ranked by value at Polymarket's price" : "ranked by our chance"}. Only lines that match ours exactly. Games that have started keep their last price before tip-off.${at}`
    : `No ${what} on Polymarket match our lines${list === "value" ? " with positive value" : ""} right now.${at}`;
}

function renderPolymarket() {
  const games = pmGames();
  document.getElementById("game-note").textContent = pmNote(games.length, "game picks");
  document.getElementById("game-list").replaceChildren(...(games.length ? games.map(gameRow)
    : [emptyRow(pm ? "No matching Polymarket lines in this view." : "Loading…")]));
  tallySet(document.getElementById("game-tally"), games, "game");
  const props = pmProps();
  document.getElementById("prop-note").textContent = pmNote(props.length, "player props");
  document.getElementById("prop-list").replaceChildren(...(props.length ? props.map(propRow)
    : [emptyRow(pm ? "No matching Polymarket lines in this view." : "Loading…")]));
  tallySet(document.getElementById("prop-tally"), props, "prop");
}

function boardRow(d, pick) {
  return h("tr", {},
    h("td", { class: "rank" }, d.rank),
    h("td", {}, pick),
    h("td", {}, pct(d.model_prob)),
    h("td", {}, pct(d.book_prob)),
    h("td", { class: d.edge >= 0 ? "pos" : "neg" }, signed(d.edge || 0, " pts")),
    h("td", { class: d.ev >= 0 ? "pos" : "neg" }, signed(d.ev || 0, "%")),
    h("td", {}, d.price));
}

function gameRow(g) {
  return boardRow(g,
    h("div", { class: "pick" }, h("b", {}, g.pick),
      h("span", {}, h("a", { href: "lookup.html#game=" + g.game_id, title: "Every pick for this game" }, matchupLabel(g.game, g.tip)),
        (g.market !== "moneyline" ? " · " + g.market : "") + " · " + g.why),
      liveGameSpan(g)));
}

function propGameStarted(gameId) {
  return data.started_game_ids?.includes(gameId) || LIVE.games[gameId]?.status >= 2;
}

LIVE.hooks.push(() => document.querySelectorAll("[data-pregame-game]").forEach((el) => {
  if (propGameStarted(el.dataset.pregameGame)) el.hidden = true;
}));

function propRow(p) {
  const pregame = { "data-pregame-game": p.game_id, hidden: propGameStarted(p.game_id) };
  const injuries = (p.game || "").split(" @ ").flatMap((team) => {
    const players = data.injuries_by_team?.[team];
    if (!players?.length) return [];
    const names = players.map(({ name, status }) => `${name} (${status})`).join(", ");
    return [h("span", { class: "team-injuries" }, h("strong", {}, team), " · " + names)];
  });
  return boardRow(p,
    h("div", { class: "pick" },
      h("b", {}, h("a", { href: "lookup.html#player=" + p.player_id, class: "plain", title: "All of his props tonight" }, p.player),
        p.status && p.status !== "Available" ? h("span", { ...pregame, class: "tag" }, p.status) : null),
      h("span", { class: "line" }, p.pick + " " + p.stat.toLowerCase()),
      h("span", {}, "We project " + p.mu + " · ", h("a", { href: "lookup.html#game=" + p.game_id }, matchupLabel(propMatchup(p.game, p.team), p.tip))),
      modelRecord(p),
      p.qualified_rules ? h("span", { class: "qualification" }, "Qualifies: " + p.qualified_rules.map(r => `${r.label} (≥${r.cutoff}%)`).join(", ")) : null,
      injuries.length ? h("div", { ...pregame, class: "matchup-injuries", role: "group", "aria-label": "Matchup injury report" }, injuries) : null,
      liveSpan(p.game_id, p.player_id, p.market, p.line, p.pick)));
}

function emptyRow(message) {
  return h("tr", {}, h("td", { colspan: 7, class: "empty" }, message));
}

function renderNoGames() {  // off day: an empty board, the next slate shows up on its own day
  document.getElementById("ranking-history").hidden = true;
  document.getElementById("qualified-controls").hidden = true;
  for (const k of ["game", "prop"]) {
    document.getElementById(k + "-note").textContent = "";
    document.getElementById(k + "-list").replaceChildren(emptyRow("No games today."));
    tallySet(document.getElementById(k + "-tally"), [], k);
  }
}

function render() {
  if (source === "pm" && propTab === QUALIFIED_TAB[0]) propTab = "overall";  // DraftKings-only tab
  const qualifiedView = propTab === QUALIFIED_TAB[0];
  document.getElementById("qualified-controls").hidden = !qualifiedView;
  document.getElementById("ranking-history").hidden = qualifiedView;
  if (!qualifiedView) renderRankingHistory(list, propTab, source);
  tabs(document.getElementById("source-tabs"), SOURCES, source, (k) => {
    source = k; render();
    if (k === "pm" && !pm) loadPolymarket().then(render);
  });
  document.querySelectorAll(".src-book").forEach((th) => { th.textContent = source === "pm" ? "Polymarket" : "Book"; });
  document.querySelectorAll(".src-odds").forEach((th) => { th.textContent = source === "pm" ? "Price" : "Odds"; });
  tabs(document.getElementById("list-tabs"), LISTS, list, (k) => { list = k; render(); });
  document.getElementById("list-note").textContent = LIST_NOTE[list];
  const v = list === "value" ? "_value" : "";
  if (futureSlate(data.date)) return renderNoGames();
  const gameTabs = list === "value" ? VALUE_GAME_TABS : GAME_TABS;
  if (!gameTabs.some(([k]) => k === gameTab)) gameTab = "overall";
  tabs(document.getElementById("game-tabs"), gameTabs, gameTab, (k) => { gameTab = k; render(); });
  if (source === "pm") {
    const propTabs = [["overall", "Overall"], MAIN_PROPS_TAB, ...Object.entries(data.stat_names || {})];
    tabs(document.getElementById("prop-tabs"), propTabs, propTab, (k) => { propTab = k; render(); });
    return renderPolymarket();
  }
  const games = (data["games" + v] || {})[gameTab] || [];
  document.getElementById("game-note").textContent = games.length
    ? `Top ${games.length} tonight. ${GAME_NOTES[list][gameTab]}${trackLine((data["track" + v] || {})[gameTab], 3)}` : "";
  document.getElementById("game-list").replaceChildren(...(games.length ? games.map(gameRow)
    : [emptyRow(list === "value" ? "No bets with positive value here tonight." : "No games with lines yet. Check back later today.")]));
  tallySet(document.getElementById("game-tally"), games, "game");

  const propTabs = [["overall", "Overall"], MAIN_PROPS_TAB, ...Object.entries(data.stat_names || {}), QUALIFIED_TAB];
  tabs(document.getElementById("prop-tabs"), propTabs, propTab, (k) => { propTab = k; render(); });
  if (qualifiedView) return renderQualifiedProps();
  const props = (data["props" + v] || {})[propTab] || [];
  const mainProps = propTab === MAIN_PROPS_TAB[0];
  const label = mainProps ? "picks across points, rebounds and assists" : propTab === "overall"
    ? "player props across every stat" : (data.stat_names[propTab] || "").toLowerCase() + " props";
  const injuryNote = Object.keys(data.injuries_by_team || {}).length
    ? " Injury status changes can move prop lines and odds before tip-off." : "";
  document.getElementById("prop-note").replaceChildren(
    props.length ? `Top ${props.length} ${label} tonight, ${list === "value" ? "ranked by value" : "ranked by our chance"}.${trackLine((data["props_track" + v] || {})[propTab], 3)}${injuryNote}` : "",
    ...(mainProps ? [" ", h("a", { href: `history.html#props/main_props/top10/${list}` }, "See the track record")] : []));
  document.getElementById("prop-list").replaceChildren(...(props.length ? props.map(propRow)
    : [emptyRow(list === "value" ? "No props with positive value in this view yet." : "No props in this view yet.")]));
  tallySet(document.getElementById("prop-tally"), props, "prop");
  try { history.replaceState(null, "", location.hash && !location.hash.startsWith("#list=") ? location.hash : (list === "value" ? "#list=value" : location.pathname)); } catch (e) { /* file:// */ }
}

function lead() {
  if (futureSlate(data.date)) { document.getElementById("kicker").textContent = noGamesLine(data.date); return; }
  const when = niceDate(data.date);
  const upd = new Date(data.picks_updated || data.updated).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  document.getElementById("kicker").textContent = `${when} · ${data.game_count} games · Picks updated ${upd}`;
}

const pages = { games: "Game picks", props: "Player props", how: "How it works" };
function showPage() {
  const fragment = location.hash.slice(1);
  const page = Object.hasOwn(pages, fragment) ? fragment : "games";
  document.getElementById("headline").textContent = pages[page];
  document.querySelector("main > .switch").hidden = page === "how";
  document.querySelectorAll("nav.main a").forEach((link) => {
    if (link.hash === "#" + page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  for (const id of Object.keys(pages)) document.getElementById(id).hidden = id !== page;
}

showPage();
window.addEventListener("hashchange", () => { showPage(); window.scrollTo(0, 0); });
if (location.hash === "#list=value") list = "value";
load("today.json").then((d) => {
  data = d; lead(); render();
  if (typeof loadHistoryQualified === "function") loadHistoryQualified();
  load("player_records.json").then((records) => { playerRecords = records; render(); })
    .catch((e) => { console.error(e); playerRecordsFailed = true; render(); });
  nextUpdateStart(d, (fresh) => {
    data = fresh; lead();
    if (globalThis.CustomLineChecker) globalThis.CustomLineChecker.refresh();
    if (typeof loadHistoryQualified === "function") loadHistoryQualified();
    Promise.all([pm ? loadPolymarket() : Promise.resolve(), load("player_records.json")
      .then((records) => { playerRecords = records; playerRecordsFailed = false; })
      .catch(() => { playerRecords = null; playerRecordsFailed = true; })]).then(render);
  });  // new rankings swap in without a reload
  if (!futureSlate(d.date)) liveStart(["games", "games_value", "props", "props_value"].flatMap((k) => Object.values(d[k] || {}).flat()).map((p) => {  // both lists
    const [away, home] = (p.game || "").split(" @ ");
    return { game_id: p.game_id, away, home };
  }));
})
  .catch((e) => { console.error(e); document.getElementById("kicker").textContent = "Couldn't load today's picks. Try refreshing."; });
