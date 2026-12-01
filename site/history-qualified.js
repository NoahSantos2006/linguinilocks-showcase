// "History-qualified" tab of the props board: up to ten picks from players whose past
// top-10 record clears a refit cash-rate cutoff. DraftKings only; ignores the Likely/Value list.
const QUALIFIED_TAB = ["qualified", "History-qualified"];
let qualifiedBoard = null, qualifiedObjective = "roi", qualifiedError = false;

function loadHistoryQualified() {
  return load("history_qualified.json").then(d => { qualifiedBoard = d; qualifiedError = false; })
    .catch(e => { console.error(e); qualifiedError = true; })
    .then(() => { if (typeof propTab !== "undefined" && propTab === QUALIFIED_TAB[0]) render(); });
}

function renderQualifiedProps() {
  const controls = document.getElementById("qualified-controls");
  const note = document.getElementById("prop-note");
  const body = document.getElementById("prop-list");
  document.getElementById("prop-tally").hidden = true;
  controls.hidden = false;
  if (!qualifiedBoard || qualifiedBoard.date !== data?.date || qualifiedError) {
    controls.replaceChildren();
    note.textContent = qualifiedError ? "Player-history filters aren't available right now. Try again later." : "Loading player-history filters…";
    body.replaceChildren(emptyRow(qualifiedError ? "Unavailable." : "Loading…"));
    return;
  }
  const mode = qualifiedBoard.modes[qualifiedObjective];
  const units = v => `${v >= 0 ? "+" : ""}${v.toFixed(2)} units`;
  const roi = v => v == null ? "—" : `${(v * 100).toFixed(1)}%`;
  const modeTabs = h("div", { class: "tabs views", role: "tablist", "aria-label": "Cutoff chosen for" });
  tabs(modeTabs, [["roi", "Best past ROI"], ["units", "Most past units"]], qualifiedObjective,
    k => { qualifiedObjective = k; render(); });
  const rules = h("details", { class: "qualified-rules" },
    h("summary", {}, "Current cutoffs and how they're picked"),
    h("ul", {}, ...mode.rules.map(r => h("li", {}, r.active
      ? `${r.label}: player cash rate ≥${r.cutoff}% · ${r.bets} past bets · ${units(r.units)} (${roi(r.roi)} ROI)`
      : `${r.label}: paused, no cutoff with positive past returns`))),
    h("p", {}, `Uses settled picks before ${qualifiedBoard.before}, refit every slate. A player needs 20 decided top-10 picks. Each cutoff needs 100 past bets over 20 dates and a positive return. Qualifying picks are ranked by today's chance, capped at ten. The strategies were chosen after looking at past results, so treat this as a backtest, not a proven edge.`));
  controls.replaceChildren(modeTabs, rules);
  note.textContent = mode.picks.length ? `${mode.picks.length} DraftKings props from players with a strong past record, ranked by our chance.` : "";
  body.replaceChildren(...(mode.picks.length ? mode.picks.map(propRow)
    : [emptyRow("No picks clear the current cutoffs tonight.")]));
}
