const MARKETS = [["moneyline", "Moneyline"], ["spread", "Spread"], ["total", "Total"]];
const signed = (x, unit) => { const v = Math.round(x * 100); return (v >= 0 ? "+" : "−") + Math.abs(v) + unit; };
const teamName = (g, t) => t === g.home ? g.home_name : t === g.away ? g.away_name : t;
const fold = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "");
let data, statNames = {};

function started(g) { return g.tip && new Date(g.tip) <= new Date(); }

function nums(p, book, ev, label = "Ours") {
  return h("div", { class: "nums three" },
    h("div", {}, h("span", {}, label), h("b", {}, pct(p))),
    h("div", {}, h("span", {}, "Book"), h("b", {}, pct(book))),
    h("div", {}, h("span", {}, "Value"), h("b", { class: ev >= 0 ? "pos" : "neg" }, ev === null || ev === undefined ? "–" : signed(ev, "%"))));
}

// ---- game picker ----
const modelPct = (p) => (p * 100).toFixed(1) + "%";

function modelWinner(g) {
  const p = g.home_win;
  if (!Number.isFinite(p)) return null;
  if (p === 0.5) return "Model only · Toss-up";
  const home = p > 0.5;
  const book = g.home_prob_novig ?? g.sides.find((s) => s.market === "moneyline" && s.side === "home")?.book_prob;
  const upset = Number.isFinite(book) && (home ? book < 0.5 : book > 0.5);
  return `Model only · ${home ? g.home : g.away} ${modelPct(home ? p : 1 - p)}${upset ? " · Projected upset" : ""}`;
}

function gameCard(g) {
  const ml = g.sides.find((s) => s.market === "moneyline" && s.likely);
  const winner = modelWinner(g);
  const lg = LIVE.games[g.game_id];
  const live = lg && lg.status !== 1;
  return h("button", { class: "gcard", type: "button", "aria-pressed": String(location.hash === "#game=" + g.game_id),
    onclick: () => go("#game=" + g.game_id) },
    h("span", { class: "gtime" + (live && lg.status === 2 ? " on" : "") },
      live ? scoreLine(lg) : started(g) ? "Started" : "Scheduled"),
    h("b", {}, matchupLabel(g.away + " @ " + g.home, g.tip)),
    g.proj_home !== null ? h("span", {}, `Projected ${g.away} ${g.proj_away}, ${g.home} ${g.proj_home}`) : null,
    winner ? h("span", { class: "gpick" }, winner) : null,
    ml ? h("span", {}, `Market-adjusted · ${ml.short} ${pct(ml.model_prob)}`) : null);
}

// ---- one game ----
function sideRow(s, g) {
  return h("li", { class: s.likely ? "ours" : "" },
    h("div", { class: "pick" },
      h("b", { class: "side-heading" },
        h("span", { class: "side-pair" }, s.pick, s.price ? h("span", { class: "price" }, s.price) : null),
        s.likely ? h("span", { class: "tag dark" }, "Our pick") : null,
        s.value ? h("span", { class: "tag" }, "Best value") : null),
      s.likely ? h("span", {}, s.why) : null,
      s.likely ? liveGameSpan({ ...s, game_id: g.game_id }) : null),
    nums(s.model_prob, s.book_prob, s.ev, s.market === "moneyline" ? "Market-adjusted" : "Ours"));
}

function propLine(d, pl) {
  // lean === false: neither side clears 53%, so no pick; still show the projection and the slightly likelier side
  const lean = d.lean !== false;
  const name = statNames[d.stat] + " ";
  const kids = [
    h("div", { class: "pick" },
      lean ? h("b", {}, name + d.pick, h("span", { class: "price" }, d.price), d.value ? h("span", { class: "tag" }, "Best value") : null)
        : h("b", {}, name + d.line, h("span", { class: "tag" }, "No lean")),
      h("span", {}, "We project " + d.mu + (lean ? "" : ` · Slightly likelier: ${d.pick} ${d.price}`)
        + (d.alt ? ` · Better value: ${d.alt.pick} ${d.alt.price} (${signed(d.alt.ev, "%")})` : "")),
      liveSpan(pl.game_id, pl.id, d.stat, d.line, lean ? d.pick : "")),
    nums(d.p, d.book, d.ev)];
  return h("li", { class: lean ? "" : "nolean" }, ...kids);
}

function playerLink(pl) {
  return h("a", { href: "#player=" + pl.id, onclick: (e) => { e.preventDefault(); go("#player=" + pl.id); } }, pl.name);
}

function showGame(g) {
  const sec = document.getElementById("detail");
  const kids = [h("div", { class: "sec-head" }, h("h2", {}, matchupLabel(`${g.away_name} at ${g.home_name}`, g.tip)),
    h("span", { class: "note" }, started(g) ? "Started · picks as of before tip" : "")),
    h("section", { id: "live-game", class: "lgame", "data-g": g.game_id, hidden: true })];
  const hw = g.home_win;
  const hasProjection = g.proj_home !== null;
  const winner = modelWinner(g);
  if (hasProjection || winner) {
    kids.push(h("div", { class: "stats" },
      hasProjection ? h("div", { class: "stat dark" }, h("span", {}, "Projected score"), h("b", {}, `${g.away} ${g.proj_away} · ${g.home} ${g.proj_home}`)) : null,
      winner ? h("div", { class: "stat" }, h("span", {}, "Model-only win probability"),
        h("b", {}, `${g.away} ${modelPct(1 - hw)} · ${g.home} ${modelPct(hw)}`)) : null));
  }
  if (!g.sides.length) kids.push(h("p", { class: "empty" }, "No lines for this game yet. Check back later today."));
  else kids.push(h("div", { class: "cols markets" }, ...MARKETS.map(([k, label]) => {
    const rows = g.sides.filter((s) => s.market === k).sort((a, b) => b.model_prob - a.model_prob);
    return rows.length ? h("div", {}, h("h3", {}, label), h("ol", { class: "list sides" }, ...rows.map((s) => sideRow(s, g)))) : null;
  })));

  const pls = data.players.filter((p) => p.game_id === g.game_id);
  const skip = data.skipped.filter((p) => p.game_id === g.game_id);
  kids.push(h("h3", { class: "sub" }, "Player props in this game"));
  if (pls.length) kids.push(h("p", { class: "note" }, "Tap a player to see each of his lines. No lean means neither side is above 53%, so we don't pick one."));
  if (!pls.length) kids.push(h("p", { class: "empty" }, "No priced player props for this game yet."));
  else {
    const block = (pl) => {
      const best = [...pl.props].sort((a, b) => b.p - a.p)[0];
      return h("details", { class: "pblock" },
        h("summary", {}, h("b", {}, pl.name), pl.status ? h("span", { class: "tag" }, pl.status) : null,
          h("span", {}, `${pl.props.length} line${pl.props.length === 1 ? "" : "s"} · surest ${statNames[best.stat].toLowerCase()} ${best.pick} ${pct(best.p)}`)),
        h("ol", { class: "list plines" }, ...pl.props.map((d) => propLine(d, pl))),
        h("p", { class: "note" }, playerLink({ ...pl, name: "Open " + pl.name + "'s page" })));
    };
    const groups = [[g.away, g.away_name], [g.home, g.home_name], [null, "Other players"]]
      .map(([t, label]) => [label, pls.filter((p) => t ? p.team === t : p.team !== g.away && p.team !== g.home)])
      .filter(([, list]) => list.length);
    for (const [label, list] of groups) {
      if (groups.length > 1) kids.push(h("p", { class: "by-title" }, label));
      kids.push(h("div", { class: "players" }, ...list.map(block)));
    }
  }
  if (skip.length) kids.push(h("p", { class: "note" }, "Skipped: " + skip.map((p) => `${p.name} (${p.status || "low minutes"})`).join(", ") + "."));
  sec.replaceChildren(...kids);
  sec.hidden = false;
  gvStart(g.game_id);
}

// ---- one player ----
function propHistory(pl) {
  const history = pl.recent_games || [];
  const props = pl.props.filter((prop) => Number.isFinite(prop.line));
  if (!history.length || !props.length) {
    return h("p", { class: "note" }, "Recent game results are unavailable for these props.");
  }
  let count = 10;
  let opponentOnly = false;
  const controls = h("div", { class: "prop-history-buttons", role: "group", "aria-label": "Games to show" });
  const market = h("select", { "aria-label": "Prop line", onchange: render },
    ...props.map((prop, i) => h("option", { value: i }, `${statNames[prop.stat]} · ${prop.line}`)));
  const chart = h("div", {});
  const summary = h("p", { class: "note", "aria-live": "polite" });
  const overall = h("button", { type: "button", onclick: () => { opponentOnly = false; render(); } }, "Overall");
  const matchup = h("button", { type: "button", disabled: !pl.opponent, onclick: () => { opponentOnly = true; render(); } },
    pl.opponent ? `vs ${pl.opponent}` : "vs Opponent");
  const scope = h("div", { class: "prop-history-buttons", role: "group", "aria-label": "Opponent filter" }, overall, matchup);
  const buttons = [5, 10].map((size) => h("button", {
    type: "button", onclick: () => { count = size; render(); },
  }, `Last ${size}`));
  controls.append(...buttons);

  function render() {
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(count === (i === 0 ? 5 : 10))));
    overall.setAttribute("aria-pressed", String(!opponentOnly));
    matchup.setAttribute("aria-pressed", String(opponentOnly));
    const { stat, line } = props[Number(market.value)];
    const games = (opponentOnly ? pl.opponent_games || [] : history).slice(0, count).reverse();
    const values = games.map((game) => game.stats[stat]).filter(Number.isFinite);
    if (!values.length) {
      summary.textContent = !games.length
        ? `No previous games against ${pl.opponent} in the game logs.`
        : "No results for this stat in the selected games.";
      chart.replaceChildren();
      return;
    }
    const over = values.filter((value) => value > line).length;
    const push = values.filter((value) => value === line).length;
    const under = values.length - over - push;
    summary.textContent = `${over} over · ${under} under${push ? ` · ${push} push` : ""} · ${values.length} game${values.length === 1 ? "" : "s"} with results`;
    const max = Math.max(...values, line, 1) * 1.2;
    const plot = h("div", { class: "prop-history-plot", style: `--columns:${games.length};--line-offset:${1 - line / max}` },
      h("div", { class: "prop-history-line", "aria-hidden": "true" }, h("span", {}, `Line ${line}`)),
      h("ol", { class: "prop-history-bars", "aria-label": `Game results for ${statNames[stat]} against ${line}, oldest first` },
        ...games.map((game) => {
          const value = game.stats[stat];
          const available = Number.isFinite(value);
          const result = !available ? "unavailable" : value > line ? "over" : value < line ? "under" : "push";
          const tooltip = [niceDate(game.date, { month: "short", day: "numeric", year: "numeric" }),
            game.team, game.opponent ? matchupLabel(`vs ${game.opponent}`, game.tip) : "", available ? `${value} · ${result}` : "Unavailable"]
            .filter(Boolean).join(" · ");
          return h("li", { title: tooltip, "aria-label": tooltip },
            h("div", { class: "prop-history-track", "aria-hidden": "true" },
              h("div", { class: `prop-history-bar ${result}`, style: `--value:${available ? 100 * value / max : 0}%` },
                h("span", {}, available ? value : "–"))),
            h("span", { class: "prop-history-team", "aria-hidden": "true" }, (opponentOnly ? game.team : game.opponent) || "–"),
            h("span", { class: "prop-history-date", "aria-hidden": "true" }, niceDate(game.date, { month: "numeric", day: "numeric", year: "2-digit" })));
        })));
    chart.replaceChildren(plot);
  }

  render();
  return h("section", { class: "prop-history", "aria-label": "Recent prop results" },
    h("div", { class: "prop-history-head" }, h("h3", {}, "Recent prop results"), scope, controls),
    h("div", { class: "prop-history-head" }, market, summary),
    chart);
}

function showPlayer(id) {
  const sec = document.getElementById("detail");
  const pl = data.players.find((p) => String(p.id) === String(id));
  const sk = pl ? null : data.skipped.find((p) => String(p.id) === String(id));
  const who = pl || sk;
  if (!who) { sec.replaceChildren(h("p", { class: "empty" }, "That player has no props tonight.")); sec.hidden = false; return; }
  const g = data.games.find((x) => x.game_id === who.game_id);
  const gameLink = g ? h("a", { href: "#game=" + g.game_id, onclick: (e) => { e.preventDefault(); go("#game=" + g.game_id); } },
    `${who.team ? teamName(g, who.team) + " · " : ""}${matchupLabel(propMatchup(g.game, who.team), g.tip)}`) : matchupLabel(propMatchup(who.game, who.team), who.tip);
  const kids = [h("div", { class: "sec-head" }, h("h2", {}, who.name, who.status ? h("span", { class: "tag" }, who.status) : null),
    h("span", { class: "note" }, gameLink))];
  if (sk) kids.push(h("p", { class: "empty" }, sk.why + "."));
  else {
    const best = [...pl.props].sort((a, b) => b.p - a.p)[0];
    kids.push(h("p", { class: "note" }, `${pl.props.length} prop line${pl.props.length === 1 ? "" : "s"} tonight. Our surest: ${statNames[best.stat].toLowerCase()} ${best.pick} at ${pct(best.p)}.`));
    kids.push(propHistory(pl));
    kids.push(h("ol", { class: "list plines wide" }, ...pl.props.map((d) => propLine(d, pl))));
  }
  sec.replaceChildren(...kids);
  sec.hidden = false;
}

// ---- search ----
function matches(q) {
  const f = fold(q).trim();
  if (!f) return [];
  const words = f.split(/\s+/);
  const hit = (s) => { const t = fold(s); return words.every((w) => t.split(" ").some((p) => p.startsWith(w)) || t.includes(w)); };
  const games = data.games.filter((g) => hit(`${g.away} ${g.home} ${g.away_name} ${g.home_name}`))
    .map((g) => ({ label: matchupLabel(`${g.away_name} at ${g.home_name}`, g.tip), sub: "", hash: "#game=" + g.game_id }));
  const teamOf = (p) => { const g = data.games.find((x) => x.game_id === p.game_id); return g && p.team ? `${p.team} ${teamName(g, p.team)}` : ""; };
  const people = [...data.players, ...data.skipped].filter((p) => hit(p.name) || (p.team && hit(teamOf(p))))
    .sort((a, b) => (hit(b.name) ? 1 : 0) - (hit(a.name) ? 1 : 0))
    .map((p) => ({ label: p.name, sub: matchupLabel(propMatchup(p.game, p.team), data.games.find(g => g.game_id === p.game_id)?.tip) + (p.status ? " · " + p.status : ""), hash: "#player=" + p.id }));
  return [...games, ...people].slice(0, 10);
}

function suggest() {
  const box = document.getElementById("suggest");
  const items = matches(document.getElementById("q").value);
  box.replaceChildren(...items.map((m, i) => h("li", { role: "option", id: "opt" + i },
    h("button", { type: "button", onclick: () => pickSuggestion(m) }, h("b", {}, m.label), h("span", {}, m.sub)))));
  if (!items.length && document.getElementById("q").value.trim())
    box.replaceChildren(h("li", { class: "none" }, "No game or player with props tonight matches that."));
  box.hidden = !box.children.length;
}
function pickSuggestion(m) {
  document.getElementById("q").value = "";
  document.getElementById("suggest").hidden = true;
  go(m.hash);
}

// ---- routing ----
function go(hash) {
  try { history.pushState(null, "", hash); } catch (e) { location.hash = hash; }
  route(true);
}
function route(scroll) {
  const m = location.hash.match(/^#(game|player)=(\w+)/);
  document.getElementById("game-grid").replaceChildren(...data.games.map(gameCard));
  const sec = document.getElementById("detail");
  if (!m) { sec.hidden = true; return; }
  if (m[1] === "game") {
    const g = data.games.find((x) => x.game_id === m[2]);
    if (g) showGame(g); else { sec.replaceChildren(h("p", { class: "empty" }, "That game isn't on tonight's slate.")); sec.hidden = false; }
  } else showPlayer(m[2]);
  if (scroll) sec.scrollIntoView({ behavior: "smooth", block: "start" });
}

const q = document.getElementById("q");
q.addEventListener("input", suggest);
q.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { const m = matches(q.value)[0]; if (m) pickSuggestion(m); }
  if (e.key === "Escape") document.getElementById("suggest").hidden = true;
});
document.addEventListener("click", (e) => { if (!e.target.closest(".search")) document.getElementById("suggest").hidden = true; });
window.addEventListener("popstate", () => route(false));

load("lookup.json").then((d) => {
  const offDay = futureSlate(d.date);
  if (offDay) d = { ...d, games: [], players: [] };  // the next slate shows up on its own day
  data = d; statNames = d.stat_names || {};
  document.getElementById("l-kicker").textContent = offDay ? noGamesLine(d.date) : d.date
    ? `${niceDate(d.date)} · ${d.games.length} games · ${d.players.length} players with props` : "No games loaded yet today.";
  route(!!location.hash);
  LIVE.hooks.push(() => {
    document.getElementById("game-grid").replaceChildren(...data.games.map(gameCard));
    if (gvRoot() && !GV.g) gvPoll();
  });
  if (offDay) { document.getElementById("game-grid").replaceChildren(h("p", { class: "empty" }, "No games today.")); return; }
  liveStart(d.games);
}).catch((e) => { console.error(e); document.getElementById("l-kicker").textContent = "Couldn't load tonight's games. Try refreshing."; });
