// Keep bookmarks from before the NBA board moved off the home page.
if (["#games", "#props", "#how", "#list=value"].includes(location.hash)) {
  location.replace("nba.html" + location.search + location.hash);
} else {
  const section = document.getElementById("noahs-bets");
  const list = document.getElementById("noahs-bet-list");

  async function refreshBets() {
    try {
      const response = await fetch("./api/noahs-bets");
      const { bets } = response.ok ? await response.json() : { bets: [] };
      list.replaceChildren(...bets.map(({ title, side, tracker }) => {
        const item = document.createElement("li");
        item.textContent = side ? `${title} (${side})` : title;
        if (tracker) {
          const stat = document.createElement("span");
          stat.className = "noahs-bet-stat";
          stat.textContent = tracker;
          item.append(" ", stat);
        }
        return item;
      }));
      section.hidden = bets.length === 0;
    } catch {
      section.hidden = true;
    }
  }

  refreshBets();
  setInterval(() => { if (!document.hidden) refreshBets(); }, 30_000);
}
