(() => {
  const $ = (id) => document.getElementById(`strategy-${id}`);
  const group = $("group");
  const season = $("season");
  const order = $("sort");
  const minimum = $("min");
  const more = $("more");
  const pageSize = 8;
  let expanded = false;

  const number = new Intl.NumberFormat("en-US");
  const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
  const signedPercent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
  const units = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero" });
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const formatDate = (value) => date.format(new Date(value));
  const name = (row) => `${row.ranking} · ${row.market} · Top ${row.n}`;
  const tone = (value) => value > 0 ? "strategy-up" : value < 0 ? "strategy-down" : "";
  const cmp = (metric) => (a, b) => b[metric] - a[metric] || b.bets - a.bets || a.n - b.n;

  function element(tag, text, className) {
    const el = document.createElement(tag);
    el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function options(select, values) {
    select.replaceChildren(...values.map((value) => new Option(value === "Overall" ? "All seasons" : value, value)));
  }

  function leader(row, metric, label) {
    const card = element("article", "", "strategy-leader");
    const value = metric === "roi" ? signedPercent.format(row.roi) : `${units.format(row.units)}u`;
    const other = metric === "roi" ? `${units.format(row.units)}u` : `${signedPercent.format(row.roi)} ROI`;
    card.append(element("h3", label), element("strong", value, tone(row[metric])),
      element("p", name(row)), element("p", row.method, "note"),
      element("p", `${number.format(row.bets)} bets · ${other}`, "note"));
    return card;
  }

  function tableRow(row) {
    const tr = document.createElement("tr");
    const info = element("td", "");
    const skipped = row.unknown + row.voids;
    info.append(element("b", name(row)), element("small", row.method));
    if (skipped) info.append(element("small", `${number.format(skipped)} ungraded or void`));
    tr.append(info, element("td", number.format(row.bets)),
      element("td", row.hit_pct === null ? "—" : percent.format(row.hit_pct)),
      element("td", signedPercent.format(row.roi), tone(row.roi)),
      element("td", `${units.format(row.units)}u`, tone(row.units)),
      element("td", `${signedPercent.format(row.roi_90_low)} to ${signedPercent.format(row.roi_90_high)}`));
    tr.title = `${formatDate(row.start)} – ${formatDate(row.end)}`;
    return tr;
  }

  function downloadResults(results) {
    const columns = Object.keys(results[0]);
    const escapeCell = (value) => value == null ? "" : '"' + String(value).replaceAll('"', '""') + '"';
    const rows = results.map((row) => columns.map((column) => escapeCell(row[column])).join(","));
    const blob = new Blob([columns.join(","), "\r\n", rows.join("\r\n"), "\r\n"], {type: "text/csv;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "strategy-results.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function start({ results, receipt }) {
    options(group, [...new Set(results.map((row) => row.group))]);

    function setSeasons() {
      const previous = season.value;
      const seasons = [...new Set(results.filter((row) => row.group === group.value).map((row) => row.season))];
      options(season, ["Overall", ...seasons.filter((value) => value !== "Overall").sort().reverse()]);
      if (seasons.includes(previous)) season.value = previous;
    }

    function render() {
      const period = results.filter((row) => row.group === group.value && row.season === season.value && row.bets > 0);
      const end = period.map((row) => row.end).sort().at(-1);
      const start = period.map((row) => row.start).sort()[0];
      const picks = period.filter((row) => row.bets >= Number(minimum.value)).sort(cmp(order.value));
      const coverage = receipt.coverage[group.value];
      const window = start ? `${formatDate(start)} – ${formatDate(end)}` : "No settled picks";
      $("window").textContent = `${window}${coverage ? ` · ${coverage.slates} archived slates` : ""} · ${number.format(picks.length)} strategies`;
      $("leaders").replaceChildren();
      if (picks.length) {
        const roiLeader = [...picks].sort(cmp("roi"))[0];
        const unitsLeader = [...picks].sort(cmp("units"))[0];
        $("leaders").append(leader(roiLeader, "roi", "Highest ROI"), leader(unitsLeader, "units", "Most net units"));
      }
      $("rows").replaceChildren(...picks.slice(0, expanded ? picks.length : pageSize).map(tableRow));
      if (!picks.length) {
        const td = element("td", "No strategies meet this minimum bet count.");
        td.colSpan = 6;
        const tr = document.createElement("tr");
        tr.append(td);
        $("rows").append(tr);
      }
      more.hidden = picks.length <= pageSize;
      more.textContent = expanded ? "Show fewer strategies" : `Show all ${number.format(picks.length)} strategies`;
      more.setAttribute("aria-expanded", String(expanded));
    }

    group.addEventListener("change", setSeasons);
    for (const select of [group, season, order, minimum]) {
      select.addEventListener("change", () => { expanded = false; render(); });
    }
    more.addEventListener("click", () => { expanded = !expanded; render(); });
    const download = $("download");
    if (results.length) {
      download.hidden = false;
      download.addEventListener("click", () => downloadResults(results));
    }
    setSeasons();
    render();
  }

  const embedded = $("data");
  const data = embedded ? Promise.resolve().then(() => JSON.parse(embedded.textContent))
    : fetch("data/strategy-results.json").then((response) => {
      if (!response.ok) throw new Error(`Strategy data request failed (${response.status})`);
      return response.json();
    });
  data.then(start).catch(() => { $("window").textContent = "Strategy results are temporarily unavailable."; });
})();
