// "Next ranking update" countdown on the home page. data/today.json carries next_updates: the times the
// PC's scheduled tasks will next re-rank the picks (web/build.py next_updates). The first one is the next.
// Once its time passes the page re-checks today.json and swaps in the new picks when they land. If they
// never land, the PC is off or asleep, so the countdown says the update will run when it is back on.
const NU_GRACE = { tip: 20, morning: 45 };  // minutes a run can take from its start to the upload
let nuData, nuOnNew, nuBusy = false, nuLastPoll = 0;

function nuWhen(ms) {
  const d = new Date(ms), now = new Date();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (d.toDateString() === now.toDateString()) return "at " + time;
  if (d.toDateString() === tomorrow.toDateString()) return "tomorrow at " + time;
  return d.toLocaleDateString("en-US", { weekday: "long" }) + " at " + time;
}
function nuIn(ms) {
  const min = Math.ceil(ms / 60000);
  if (min <= 1) return "in about a minute";
  if (min < 60) return `in ${min} min`;
  const hr = Math.floor(min / 60), rest = min % 60;
  return `in ${hr} hr${rest ? " " + rest + " min" : ""}`;
}

function nuLeft(ms) {
  const min = Math.ceil(ms / 60000);
  return min <= 1 ? "a minute" : `${min} min`;
}

async function nuPoll() {
  if (nuBusy) return;
  nuBusy = true; nuLastPoll = Date.now();
  try {
    const d = await load("today.json");
    if (d.updated !== nuData.updated) { nuData = d; if (nuOnNew) nuOnNew(d); }
  } catch (e) { /* offline: try again on the next tick */ }
  nuBusy = false;
  nuTick();
}

function nuTick() {
  const el = document.getElementById("next-update");
  const next = (nuData?.next_updates || [])[0];
  if (!el || !next) { if (el) el.hidden = true; return; }
  const at = Date.parse(next.at), now = Date.now();
  const est = next.est_min ? next.est_min * 60000 : 0;  // typical run length from the refresh logs (build.run_minutes)
  const grace = Math.max((NU_GRACE[next.kind] || 20) * 60000, 2 * est);
  let state, text, bar = null;
  if (now < at) {
    state = "soon";
    text = `Next ranking update ${nuIn(at - now)} (${nuWhen(at)}): ${next.what}.`;
  } else if (now < at + grace) {
    state = "running";
    const done = now - at, left = est - done;
    if (!est) {
      text = `Ranking update in progress: ${next.what}. New picks should show up here within a few minutes.`;
    } else if (left > 30000) {
      text = `Ranking update in progress: ${next.what}. About ${nuLeft(left)} left ` +
        `(started ${nuWhen(at)}, usually takes about ${Math.round(est / 60000)} min). New picks will show up here on their own.`;
    } else {
      text = `Ranking update in progress: ${next.what}. Taking a little longer than usual ` +
        `(usually about ${Math.round(est / 60000)} min), should be done any minute. New picks will show up here on their own.`;
    }
    if (est) {
      const pct = Math.min(97, Math.max(2, 100 * done / est));
      bar = h("b", { class: "nu-bar", role: "progressbar", "aria-label": "Update progress",
        "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(pct)) });
      bar.style.setProperty("--pct", pct + "%");
    }
    if (now - nuLastPoll > 60000) nuPoll();
  } else {
    state = "asleep";
    text = "Next ranking update: soon. The computer that runs our picks is off or asleep right now, " +
      "so the update will run as soon as it is back on.";
    if (now - nuLastPoll > 180000) nuPoll();
  }
  el.hidden = false;
  el.className = "next-update " + state;
  el.replaceChildren(h("i", { "aria-hidden": "true" }), bar ? h("span", {}, text, bar) : h("span", {}, text));
}

function nextUpdateStart(d, onNew) {
  nuData = d; nuOnNew = onNew; nuLastPoll = Date.now();
  nuTick();
  setInterval(nuTick, 15000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) nuTick(); });  // phones pause timers
}
