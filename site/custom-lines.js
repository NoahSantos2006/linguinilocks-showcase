/* Pure scoring helpers are shared with the Node regression tests. */
(() => {
  const logit = p => { p = Math.max(.01, Math.min(.99, p)); return Math.log(p / (1 - p)); };
  function decimalOdds(value, format) {
    const text = String(value).trim().replace(/\u2212/g, "-").replace(/[x×]$/i, "").trim();
    if (!text) return null;
    const number = Number(text);
    if (!Number.isFinite(number)) throw new Error("Enter a valid payout multiplier or American odds.");
    if (format === "decimal") {
      if (number <= 1) throw new Error("The payout multiplier must be greater than 1 and include your stake.");
      return number;
    }
    if (Math.abs(number) < 100) throw new Error("American odds must be at least +100 or at most −100.");
    return number > 0 ? 1 + number / 100 : 1 + 100 / Math.abs(number);
  }
  function estimate(model, line, side, own = null, other = null) {
    if (!Number.isFinite(line) || line < 0 || line > model.max_line || !Number.isInteger(line * 2))
      throw new Error(`Enter a line from 0 to ${model.max_line} in steps of 0.5.`);
    let over = model.over[line * 2];
    if (!Number.isFinite(over)) throw new Error("A projection is unavailable for this line.");
    if (own !== null || other !== null) {
      if (own === null) throw new Error("Add your side's odds, or leave both odds fields blank.");
      if (!model.calibration) throw new Error("Odds-adjusted estimates are unavailable for this prop. Clear the odds to use the projection alone.");
      const selected = other === null ? 1 / own : (1 / own) / (1 / own + 1 / other);
      const marketOver = side === "over" ? selected : 1 - selected;
      const weights = model.calibration;
      const score = weights.intercept + weights.model * logit(over) + weights.market * logit(marketOver);
      over = 1 / (1 + Math.exp(-score));
    }
    return side === "over" ? over : 1 - over;
  }
  function history(games, stat, line, side) {
    const values = (games || []).slice(0, 10).map(game => game.stats?.[stat]).filter(Number.isFinite);
    const pushes = values.filter(value => value === line).length;
    const wins = values.filter(value => side === "over" ? value > line : value < line).length;
    const losses = values.length - wins - pushes;
    return { wins, losses, pushes, count: values.length, hit: wins + losses ? wins / (wins + losses) : null };
  }
  globalThis.CustomLineMath = { decimalOdds, estimate, history };
})();

(() => {
  if (typeof document === "undefined") return;
  const toggle = document.getElementById("custom-line-toggle");
  if (!toggle) return;
  const el = suffix => document.getElementById("custom-line-" + suffix);
  const panel = el("panel"), form = el("form"), result = el("result"), error = el("error"), status = el("status");
  const playerInput = el("player"), statInput = el("stat"), lineInput = el("number"), sideInput = el("side");
  const math = globalThis.CustomLineMath;
  const normalize = value => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  let snapshot = null, loading = false;
  const findPlayer = () => snapshot?.players.find(player => normalize(player.name) === normalize(playerInput.value));
  const clearResult = () => { result.hidden = true; error.hidden = true; };
  function updatePlayer() {
    clearResult();
    const player = findPlayer();
    const previous = statInput.value;
    const available = new Set([...Object.keys(player?.line_models || {}), ...(player?.props || []).map(prop => prop.stat)]);
    statInput.replaceChildren(...Object.entries(snapshot?.stat_names || {}).filter(([stat]) => available.has(stat))
      .map(([stat, name]) => h("option", { value: stat }, name)));
    if (available.has(previous)) statInput.value = previous;
    updateLine();
  }
  function updateLine() {
    clearResult();
    const prop = findPlayer()?.props.find(prop => prop.stat === statInput.value);
    lineInput.value = prop?.line ?? "";
  }
  function priceLabels() {
    const american = el("format").value === "american";
    const side = sideInput.value === "over" ? "Over" : "Under", opposite = side === "Over" ? "Under" : "Over";
    el("price-label").firstChild.nodeValue = `${side} ${american ? "odds" : "multiplier"} `;
    el("opposite-label").firstChild.nodeValue = `${opposite} ${american ? "odds" : "multiplier"} (optional) `;
    el("price").placeholder = american ? "e.g. −110" : "e.g. 1.85";
    el("opposite").placeholder = american ? "e.g. +100" : "e.g. 1.95";
    el("odds-note").textContent = (american ? "Use signed odds, such as −110 or +150. " : "Multipliers include your stake. ")
      + "Both prices must be for this exact line. Add both sides to remove the sportsbook's margin.";
  }
  async function refresh() {
    if (loading) return;
    loading = true;
    clearResult();
    try {
      const data = await load("lookup.json");
      if (!Array.isArray(data.players) || !data.date) throw new Error("No current slate");
      snapshot = data;
      el("players").replaceChildren(...data.players.map(player => h("option", { value: player.name }, player.game)));
      form.hidden = !data.players.length;
      status.replaceChildren(document.createTextNode(data.players.length
        ? `Slate: ${niceDate(data.date)} · ${data.players.length} players. Estimates use the latest published pregame projections.`
        : "No players with projections on this slate yet. Check back after the next update."));
      if (data.players.length) updatePlayer();
    } catch (err) {
      snapshot = null;
      form.hidden = true;
      status.replaceChildren(document.createTextNode("Couldn't load player projections. "), h("button", { type: "button", onclick: refresh }, "Try again"));
    } finally { loading = false; }
  }
  toggle.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden && !snapshot) refresh();
  });
  playerInput.addEventListener("input", updatePlayer);
  statInput.addEventListener("change", updateLine);
  form.addEventListener("input", clearResult);
  form.addEventListener("change", clearResult);
  sideInput.addEventListener("change", () => {
    // Prices belong to sides, so retain their identity when switching the pick.
    const own = el("price").value;
    el("price").value = el("opposite").value;
    el("opposite").value = own;
    priceLabels();
  });
  el("format").addEventListener("change", () => {
    el("price").value = ""; el("opposite").value = "";
    priceLabels();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    clearResult();
    try {
      const player = findPlayer();
      if (!player) throw new Error("Choose a player from the suggestions for this slate.");
      const stat = statInput.value, side = sideInput.value, line = Number(lineInput.value);
      if (!stat) throw new Error("Choose a prop for this player.");
      if (!lineInput.value.trim() || !Number.isFinite(line) || line < 0 || line > 200 || !Number.isInteger(line * 2))
        throw new Error("Enter a line from 0 to 200 in steps of 0.5.");
      const own = math.decimalOdds(el("price").value, el("format").value);
      const other = math.decimalOdds(el("opposite").value, el("format").value);
      if (own === null && other !== null) throw new Error("Add your side's odds, or leave both odds fields blank.");
      const game = snapshot.games.find(game => game.game_id === player.game_id);
      const model = player.line_models?.[stat];
      const past = snapshot.date < etToday();
      const started = game?.tip && new Date(game.tip) <= new Date();
      const eligible = !past && !started && !!game?.tip;
      const probability = model && eligible ? math.estimate(model, line, side, own, other) : null;
      const record = math.history(player.recent_games, stat, line, side);
      const percent = value => value === null ? "—" : (value * 100).toFixed(1) + "%";
      const estimateLabel = own === null ? "Projection estimate" : "Odds-adjusted estimate";
      const estimateNote = probability === null ? (past || started ? "Game started or slate is past. Pregame estimates only." : !game?.tip ? "Tip-off time unavailable; pregame estimate withheld." : "Projection unavailable for this prop.")
        : own === null ? "Model only; no sportsbook odds used."
        : other === null ? "Uses your price; sportsbook margin is included." : "Uses both prices with sportsbook margin removed.";
      result.replaceChildren(
        h("h3", {}, `${player.name} · ${side === "over" ? "Over" : "Under"} ${line} ${snapshot.stat_names[stat].toLowerCase()}`),
        h("p", { class: "note" }, `${player.game} · ${niceDate(snapshot.date)}${player.status ? " · " + player.status : ""}`),
        h("div", { class: "custom-line-metrics" },
          h("div", {}, h("p", { class: "note" }, estimateLabel), h("strong", { class: "custom-line-value" }, percent(probability)), h("p", { class: "note" }, estimateNote)),
          h("div", {}, h("p", { class: "note" }, `Last ${record.count || "10"} appearances`), h("strong", { class: "custom-line-value" }, percent(record.hit)),
            h("p", { class: "note" }, record.count ? `${record.wins} wins · ${record.losses} losses · ${record.pushes} pushes` : "Recent game results unavailable."))),
        h("p", { class: "note" }, `Pushes are excluded from both percentages. History uses up to 10 appearances before ${snapshot.date}.`),
        model ? h("p", { class: "note" }, `Projected ${model.mu.toFixed(1)} ${snapshot.stat_names[stat].toLowerCase()}. ${model.issued_at ? "Projection issued " + new Date(model.issued_at).toLocaleString() + "." : ""}`) : null,
        own !== null ? h("p", { class: "note" }, "Enter odds for this exact line. Odds adjustments use the board's fitted calibration; custom lines are not separately validated.") : null);
      result.hidden = false;
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    }
  });
  priceLabels();
  globalThis.CustomLineChecker = { refresh: () => { if (snapshot) refresh(); } };
})();
