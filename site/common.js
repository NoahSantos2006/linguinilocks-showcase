const MAIN_PROPS_TAB = ["main_props", "Points, Rebounds & Assists"];

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.setAttribute("style", v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false)
    el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const pct = (p) => (p === null || p === undefined) ? "–" : Math.round(p * 100) + "%";
const money = (units) => Math.round(Math.abs(units) * 100) === 0 ? "$0" : (units >= 0 ? "+$" : "\u2212$") + Math.round(Math.abs(units) * 100).toLocaleString("en-US");
function niceDate(iso, opts) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", opts || { weekday: "long", month: "long", day: "numeric" });
}
// today's date in US Eastern, the NBA's calendar ("YYYY-MM-DD")
const etToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
// the refresh already built the next slate (e.g. an off day): the page shows an empty board until that day
const futureSlate = (iso) => !!iso && iso > etToday();
function noGamesLine(next) {
  return `${niceDate(etToday())} · No games today. Next games ${niceDate(next, { weekday: "long", month: "short", day: "numeric" })}`;
}
function tabs(container, items, current, onPick) {
  container.replaceChildren(...items.map(([key, label]) => h("button", {
    role: "tab", type: "button", "aria-selected": key === current ? "true" : "false",
    onclick: () => onPick(key)
  }, label)));
}
async function load(name) {
  const r = await fetch("data/" + name + "?v=" + Date.now());
  if (!r.ok) throw new Error(name + " " + r.status);
  return r.json();
}

function trackRecordInteraction(svg, svgNode, days, { left, right, top, bottom, x, y, dateInput, heading, openDay }) {
  const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", signDisplay: "exceptZero" });
  const plot = svgNode("rect", {
    x: left, y: top, width: right - left, height: bottom - top, fill: "transparent",
    tabindex: "0", role: "button", "aria-label": "Explore daily results. Use arrow keys, then Enter to open a day.",
    style: "cursor: pointer",
  });
  const marker = svgNode("g", { visibility: "hidden", "pointer-events": "none", "aria-hidden": "true" });
  const crosshair = svgNode("line", { y1: top, y2: bottom, stroke: "#627A45", "stroke-dasharray": "3 3" });
  const dot = svgNode("circle", { r: 4, fill: "#3D4F2A", stroke: "#fff", "stroke-width": 1.5 });
  const label = svgNode("g", {});
  const labelWidth = 200, labelHeight = 63;
  const dateText = svgNode("text", { x: 10, y: 17, "font-size": 12, fill: "#4F5A40" });
  const dailyText = svgNode("text", { x: 10, y: 35, "font-size": 13, "font-weight": 600, fill: "#26351D" });
  const totalText = svgNode("text", { x: 10, y: 52, "font-size": 13, fill: "#4F5A40" });
  label.append(svgNode("rect", {
    width: labelWidth, height: labelHeight, rx: 5, fill: "#FAF8EF", stroke: "#C4AE80",
  }), dateText, dailyText, totalText);
  marker.append(crosshair, dot, label);
  svg.append(plot, marker);

  let cursor = days.length - 1;
  const clampIndex = (index) => Math.max(0, Math.min(days.length - 1, index));
  function highlight(index) {
    cursor = clampIndex(index);
    const { date, units, cum } = days[cursor];
    const px = x(cursor), py = y(cum);
    crosshair.setAttribute("x1", px);
    crosshair.setAttribute("x2", px);
    dot.setAttribute("cx", px);
    dot.setAttribute("cy", py);
    const labelX = Math.max(left, Math.min(px - labelWidth / 2, right - labelWidth));
    const labelY = py - labelHeight - 10 >= top ? py - labelHeight - 10 : Math.min(py + 10, bottom - labelHeight);
    label.setAttribute("transform", `translate(${labelX} ${labelY})`);
    dateText.textContent = niceDate(date, { month: "short", day: "numeric", year: "numeric" });
    dailyText.textContent = `Daily profit/loss ${dollars.format(units * 100)}`;
    totalText.textContent = `Running total ${dollars.format(cum * 100)}`;
    plot.setAttribute("aria-label", `${dateText.textContent}, ${dailyText.textContent}, ${totalText.textContent}. Use arrow keys or Enter to open.`);
    marker.setAttribute("visibility", "visible");
  }
  const hide = () => marker.setAttribute("visibility", "hidden");
  function pointerIndex(event) {
    const rect = plot.getBoundingClientRect();
    return clampIndex(Math.floor((event.clientX - rect.left) / rect.width * days.length));
  }
  plot.addEventListener("mousedown", (event) => event.preventDefault());
  plot.addEventListener("pointermove", (event) => highlight(pointerIndex(event)));
  plot.addEventListener("pointerleave", hide);
  plot.addEventListener("focus", () => {
    const index = days.findIndex(({ date }) => date === dateInput.value);
    highlight(index === -1 ? cursor : index);
  });
  plot.addEventListener("blur", hide);
  function selectDay(index) {
    openDay(days[index].date);
    hide();
    heading.tabIndex = -1;
    heading.style.outline = "none";
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "center" });
  }
  plot.addEventListener("click", (event) => selectDay(event.detail ? pointerIndex(event) : cursor));
  plot.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      highlight(cursor + (event.key === "ArrowLeft" ? -1 : 1));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectDay(cursor);
    }
  });
}
function propMatchup(game, team) {
  const [away, home] = (game || "").split(" @ ");
  return home && team === home ? `${home} vs. ${away}` : game || "";
}

function gameStartTime(iso) {
  if (!iso) return "";
  const time = new Date(iso);
  if (!Number.isFinite(time.getTime())) return "";
  return time.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}

function matchupLabel(game, tip) {
  const time = gameStartTime(tip);
  return (game || "") + (time ? " · " + time : "");
}
