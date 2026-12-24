# Linguini Locks

![Linguini Locks](site/og-image.png)

Linguini Locks is a sports prediction site I built and run. Every NBA game day it ranks game picks (moneyline, spread, total) and player props, compares each one with the sportsbook and prediction-market price, and grades every pick afterward in a public track record.

**Live site:** [linguinilocks.pages.dev](https://linguinilocks.pages.dev)

This repo is a showcase. The full prediction engine (data pipeline, models, research and betting audits) stays in a private repo.

## What it does

- **Game picks.** Win, spread and total probabilities for every game, ranked by chance to hit or by value against DraftKings and Polymarket prices. Spreads were taken off the value list in December 2026 because they showed no edge there.
- **Player props.** Projections for points, rebounds, assists, threes, steals, blocks and combos, ranked against the posted lines.
- **Check your line.** Enter any player, prop and line, plus optional odds, and get the model's estimate with the sportsbook margin removed.
- **Live scores** during games, served through a Cloudflare worker.
- **Track record.** Every published pick is graded, with wins, losses, units and ROI by season and by bet type. Late NBA stat corrections are applied to the last week of prop results.
- **Strategy leaderboard.** Compares simple rules (top 1 to top 10 picks a day, by list and stat) on the same graded record, with 90% ROI ranges.

## Results

Daily top 3 "most likely" picks, flat 1-unit stakes. Numbers are from the live site, through 2026-12-23.

| Board | Period | Record | Hit rate | ROI |
|---|---|---|---|---|
| Player props | 2025-26 (backtest) | 445–148 | 75.0% | +4.1% |
| Player props | 2026-27 so far | 133–45 | 74.7% | +2.3% |
| Player props | live picks only, since Nov 4, 2026 | 109–35 | 75.7% | +4.2% |
| Game picks | 2025 playoffs (backtest) | 50–31 | 61.7% | −12.2% |
| Game picks | 2025-26 (backtest) | 426–136 | 75.8% | −2.3% |
| Game picks | 2026-27 so far | 145–41 | 78.0% | +3.3% |
| Game picks | live picks only, since Nov 4, 2026 | 109–35 | 75.7% | +0.2% |

- **Backtest and live.** Picks before Nov 4, 2026 are walk-forward replays, where the model only sees data from before each game day. Later picks were posted before tip-off. The "2026-27 so far" rows include both.
- **Prices.** Picks are graded at saved sportsbook odds. Some backtest picks use Kalshi prices from 10 minutes before tip-off, with estimated fees and assumed fills.
- **How to read it.** Hit rates are high because this list leans on favorites, so ROI is the honest test. Props are ahead in both seasons, but the live sample is still small. Game picks are close to break-even live and slightly behind over the full record (−2.1%).

## How it works

1. **Ingest.** Box scores, play-by-play, schedules, injury reports and odds are pulled into PostgreSQL every day.
2. **Features.** For each game: opponent-adjusted team ratings, recent form, four factors, pace, rest and back-to-backs, travel and time zones, altitude, injuries and player-level strength (APM), and roster continuity.
3. **Models.** Ridge regression predicts the margin, which gives win and cover probabilities, and a second ridge model predicts the total. For props, XGBoost projects each player's minutes and stats, a negative binomial distribution turns the projection into over/under chances, and a calibration step corrects those chances using past results.
4. **Validation.** For research, train on 2021-22 to 2023-24, pick features and models on 2024-25, and score once on 2025-26 and the current season. Feature groups are added or removed only when they improve out-of-sample results. The live models are then refit on all completed games.
5. **Leak checks.** Backtests are reviewed for information that was not available before tip-off. A December 2026 review found no after-tip data in the live model or the published record. It did find seven smaller problems, mostly in research backtests, such as injury reports newer than the betting line. All seven are fixed.
6. **Publish.** Scheduled Windows tasks run a full update each day and re-predict each game about 30 minutes before tip-off, as injury news and lines move. Each run builds a static site and deploys it to Cloudflare Pages, and failed uploads are retried automatically.

## Tech stack

- **Data and modeling:** Python, pandas, NumPy, scikit-learn, XGBoost, SciPy, SQLAlchemy, PostgreSQL, nba_api
- **Website:** hand-written HTML, CSS and vanilla JavaScript (no framework), self-hosted fonts, strict Content Security Policy
- **Hosting:** Cloudflare Pages with a Pages worker for live scores and market prices
- **Automation:** Windows Task Scheduler and PowerShell

## Screenshots

| Game picks | Track record |
|---|---|
| ![Game picks](screenshots/nba-desktop.png) | ![Track record](screenshots/history-desktop.png) |

| Player lookup | Phone |
|---|---|
| ![Player lookup](screenshots/lookup-desktop.png) | ![Phone view](screenshots/nba-phone.png) |

## What's in this repo

- [`site/`](site/) — the front end of the live site as of December 24, 2026: pages, styles and scripts. The Cloudflare worker is not included, and the `data/` JSON it reads is generated by the private pipeline, so open the [live site](https://linguinilocks.pages.dev) to see it working.
- [`model-sample/ratings.py`](model-sample/ratings.py) — one feature module from the engine: opponent-adjusted team ratings and a time-varying home-court edge, refit with ridge regression before every game day.
- [`screenshots/`](screenshots/) — the site on December 24, 2026, showing the picks for December 25.

## Disclaimer

For entertainment only. 21+. Past results do not promise future ones.

Fonts in `site/fonts/` (Fraunces, Inter, Caveat, Courier Prime, Special Elite) are from Google Fonts under the SIL Open Font License.
