"""Opponent-adjusted team ratings and a home-court edge that changes over time.

Before every game day, a ridge regression is fit on the season's earlier games (plus last
season's games at a lower weight): net points per 100 possessions = home edge + home team
rating - away team rating. Ridge shrinks each team toward average, which matters early on.
"""

import numpy as np
import pandas as pd

PRIOR_SEASON_WEIGHT = 0.3
RIDGE_PENALTY = 8.0


def fit_ratings(home_idx, away_idx, neutral, y, w, n_teams) -> tuple[np.ndarray, float]:

    n = len(y)
    X = np.zeros((n, n_teams + 1))
    rows = np.arange(n)
    X[rows, home_idx] = 1.0
    X[rows, away_idx] = -1.0
    X[:, n_teams] = 1.0 - neutral

    penalty = np.full(n_teams + 1, RIDGE_PENALTY)
    penalty[n_teams] = 1e-6  # the home edge itself is not shrunk

    XtW = X.T * w
    beta = np.linalg.solve(XtW @ X + np.diag(penalty), XtW @ y)

    return beta[:n_teams], float(beta[n_teams])


def adjusted_ratings(games: pd.DataFrame, target: str = "home_net_per100", name: str = "adj_net",
                     hca_name: str | None = "league_hca") -> pd.DataFrame:
    """Adds home_{name}, away_{name} and the league home edge (per 100 possessions) to every game.

    By default the ratings come from actual net rating; pass another per-game target, such as
    the luck-adjusted net rating, to rate teams on that instead.
    """

    games = games.sort_values(["game_date", "game_id"]).reset_index(drop=True)
    teams = pd.Index(sorted(set(games["home_team_id"]) | set(games["away_team_id"])))
    home_idx = teams.get_indexer(games["home_team_id"])
    away_idx = teams.get_indexer(games["away_team_id"])
    neutral = games["is_neutral"].astype(float).to_numpy()
    y = games[target].to_numpy()
    done = games["is_completed"].to_numpy() & ~np.isnan(y)

    season_order = {s: i for i, s in enumerate(sorted(games["season"].unique()))}
    season_num = games["season"].map(season_order).to_numpy()
    dates = pd.to_datetime(games["game_date"]).to_numpy()

    home_adj = np.full(len(games), np.nan)
    away_adj = np.full(len(games), np.nan)
    hca = np.full(len(games), np.nan)

    for day in np.unique(dates):

        today = np.where(dates == day)[0]
        s = season_num[today[0]]

        current = done & (season_num == s) & (dates < day)
        previous = done & (season_num == s - 1)
        use = current | previous

        if use.sum() < 30:
            continue

        weights = np.where(current[use], 1.0, PRIOR_SEASON_WEIGHT)
        ratings, edge = fit_ratings(home_idx[use], away_idx[use], neutral[use], y[use], weights, len(teams))

        home_adj[today] = ratings[home_idx[today]]
        away_adj[today] = ratings[away_idx[today]]
        hca[today] = edge

    games = games.assign(**{f"home_{name}": home_adj, f"away_{name}": away_adj})

    return games.assign(**{hca_name: hca}) if hca_name else games
