// Today's ranking updates for the selected odds source, prop tab and list (Most likely / Best value).
// DraftKings and Polymarket keep separate archives with the same shape.
const RANKING_FILES = { dk: "ranking_history.json", pm: "pm_ranking_history.json" };
const rankingArchives = {};
let rankingArchive, rankingSource = "dk", rankingMode = "likely", rankingCategory = "overall", rankingPick = null;
const rankingTime = stamp => new Date(stamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const rankLabel = r => r == null ? "Out" : "#" + r;

async function loadRankingArchive() {
  const src = rankingSource;
  if (!document.getElementById("ranking-history").open || rankingArchives[src]) return;
  try {
    rankingArchives[src] = await load(RANKING_FILES[src]);
    if (src === rankingSource) renderRankingHistory(rankingMode, rankingCategory, src);
  } catch (error) {
    console.error("Ranking history failed to load", error);
    if (src === rankingSource) document.getElementById("ranking-note").textContent = "Couldn't load today's ranking updates. Close and reopen to retry.";
  }
}

function rankingToday() {
  const days = rankingArchive?.days || {};
  const day = (typeof data !== "undefined" && data?.date && days[data.date]) ? data.date : Object.keys(days).sort().pop();
  return day ? days[day] : null;
}

function rankingMove(p, before) {
  const prev = before.find(q => q.player_id === p.player_id && q.market === p.market && q.side === p.side && q.line === p.line);
  if (!prev) return h("span", { class: "chip" }, "New");
  const d = prev.rank - p.rank;
  return d ? h("span", { class: "chip " + (d > 0 ? "pos" : "neg") }, (d > 0 ? "▲ " : "▼ ") + Math.abs(d)) : null;
}

function rankingRow(p, before) {
  const edge = p.model_prob != null && p.book_prob != null ? p.model_prob - p.book_prob : null;
  const metric = (label, value, className) => h("div", {},
    h("span", {}, label), h("b", { class: className }, value));
  const signedMetric = (label, value, unit) => {
    if (value == null) return metric(label, "–");
    const rounded = Math.round(value * 100);
    return metric(label, (rounded < 0 ? "−" : "+") + Math.abs(rounded) + unit, rounded < 0 ? "neg" : "pos");
  };
  return h("li", {},
    h("span", { class: "rank" }, p.rank),
    h("div", { class: "pick" },
      h("b", {}, p.player, p.status ? h("span", { class: "tag" }, p.status) : null, before ? " " : null, before ? rankingMove(p, before) : null),
      h("span", { class: "line" }, p.pick + " " + String(p.stat).toLowerCase() + " ", h("span", { class: "price" }, p.price)),
      h("span", {}, (p.mu != null ? "We projected " + p.mu + " · " : "") + matchupLabel(propMatchup(p.game, p.team), p.tip || data?.game_tips?.[p.game_id]))),
    h("div", { class: "nums" },
      metric("Ours", pct(p.model_prob)),
      metric("Book", pct(p.book_prob)),
      signedMetric("Edge", edge, " pts"),
      signedMetric("Value", p.ev, "%")));
}

function renderRankingHistory(mode, category, src = "dk") {
  if (src !== rankingSource) rankingPick = null;  // update times differ between sources
  rankingMode = mode;
  rankingCategory = category;
  rankingSource = src;
  rankingArchive = rankingArchives[src];
  document.querySelector("#ranking-history summary small").textContent = src === "pm"
    ? "How the Polymarket list moved as prices changed" : "How this list moved as lines and injury news came in";
  if (!rankingArchive) {
    document.getElementById("ranking-note").textContent = "Loading today's updates…";
    document.getElementById("ranking-updates").replaceChildren();
    document.getElementById("ranking-snapshot").replaceChildren();
    document.getElementById("ranking-changes").replaceChildren();
    loadRankingArchive();
    return;
  }
  const today = rankingToday();
  const snaps = today?.snapshots || [];
  const pills = document.getElementById("ranking-updates");
  const note = document.getElementById("ranking-note");
  const list = document.getElementById("ranking-snapshot");
  const delta = document.getElementById("ranking-changes");
  delta.replaceChildren();
  if (!snaps.length) {
    pills.replaceChildren(); list.replaceChildren();
    note.textContent = "No ranking updates recorded yet today.";
    return;
  }
  if (rankingPick == null || rankingPick >= snaps.length) rankingPick = snaps.length - 1;
  const order = snaps.map((s, i) => i).reverse();
  tabs(pills, order.map(i => [String(i), rankingTime(snaps[i].updated) + (i === snaps.length - 1 ? " · Latest" : "")]),
    String(rankingPick), k => { rankingPick = Number(k); renderRankingHistory(rankingMode, rankingCategory, rankingSource); });

  const key = mode === "value" ? "props_value" : "props";
  const snap = snaps[rankingPick];
  const prevSnap = rankingPick > 0 ? snaps[rankingPick - 1] : null;
  const rows = snap.lists[key]?.[category] || [];
  const before = prevSnap ? (prevSnap.lists[key]?.[category] || []) : null;
  const label = category === "overall" ? "Overall"
    : category === MAIN_PROPS_TAB[0] ? MAIN_PROPS_TAB[1] : (data?.stat_names?.[category] || category);
  note.textContent = `${src === "pm" ? "Polymarket · " : ""}${label} · ${mode === "value" ? "Best value" : "Most likely"} · as of ${rankingTime(snap.updated)}` +
    (rankingPick === 0 ? " (first update today)" : "");
  list.replaceChildren(...(rows.length ? rows.map(p => rankingRow(p, before))
    : [h("li", { class: "empty" }, "No picks in this list at this update.")]));

  const updates = snap.changes?.[key]?.[category] || [];
  delta.append(h("h3", {}, "What changed", h("small", {}, prevSnap ? ` since ${rankingTime(prevSnap.updated)}` : "")));
  if (!prevSnap) {
    delta.append(h("p", { class: "note" }, "First update of the day, nothing to compare yet."));
  } else if (!updates.length) {
    delta.append(h("p", { class: "note" }, "This list didn't change at this update."));
  } else {
    delta.append(h("ol", { class: "list changes" }, ...updates.map(p => {
      const up = p.before_rank == null || (p.after_rank != null && p.after_rank < p.before_rank);
      return h("li", {},
        h("div", { class: "pick" },
          h("b", {}, p.player),
          h("span", { class: "line" }, p.pick + " " + String(p.stat).toLowerCase()),
          h("span", {}, p.reasons.join(" "))),
        p.before_rank === p.after_rank ? h("span", { class: "chip" }, "Still #" + p.after_rank)
          : h("span", { class: "chip " + (p.after_rank == null ? "neg" : up ? "pos" : "neg") },
            rankLabel(p.before_rank) + " → " + rankLabel(p.after_rank)));
    })));
  }
}

// Load on first open; app.js owns the selected tab and list.
document.getElementById("ranking-history").addEventListener("toggle", loadRankingArchive);
