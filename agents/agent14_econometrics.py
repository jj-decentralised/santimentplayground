#!/usr/bin/env python3
from pathlib import Path
from typing import List

import numpy as np
import pandas as pd
import statsmodels.formula.api as smf
from statsmodels.tsa.stattools import grangercausalitytests, coint
from statsmodels.tsa.api import VAR

from lib.io_utils import write_csv


def main():
    root = Path(__file__).resolve().parents[1]
    features_path = root / "data" / "features.csv"
    if not features_path.exists():
        raise SystemExit("Missing features.csv. Run agent13_feature_engineering.py first.")

    df = pd.read_csv(features_path)
    df["date"] = pd.to_datetime(df["date"])

    # Panel regression: returns ~ lagged drivers + asset fixed effects
    panel_cols = [
        "return",
        "lag1_daily_active_addresses",
        "lag1_social_volume_total",
        "lag1_transaction_volume",
        "lag1_exchange_netflow",
    ]
    panel_df = df.dropna(subset=["slug"] + panel_cols).copy()
    panel_df = panel_df.rename(columns={"return": "ret"})

    panel_results = []
    if not panel_df.empty:
        formula = (
            "ret ~ lag1_daily_active_addresses + lag1_social_volume_total + "
            "lag1_transaction_volume + lag1_exchange_netflow + C(slug)"
        )
        model = smf.ols(formula=formula, data=panel_df).fit()
        for param, coef, tval, pval in zip(model.params.index, model.params.values, model.tvalues.values, model.pvalues.values):
            panel_results.append([param, coef, tval, pval])

    write_csv(root / "data" / "econ_panel_regression.csv", ["parameter", "coef", "t_stat", "p_value"], panel_results)

    # Market index (cap-weighted) return
    beta_rows = []
    if "marketcap_usd" in df.columns and "return" in df.columns:
        mkt = df.dropna(subset=["marketcap_usd", "return"]).copy()
        if not mkt.empty:
            mkt["weight"] = mkt.groupby("date")["marketcap_usd"].transform(lambda x: x / x.sum())
            mkt_index = mkt.groupby("date").apply(lambda g: (g["weight"] * g["return"]).sum()).rename("market_return")
            mkt = mkt.merge(mkt_index, on="date")
            for slug, g in mkt.groupby("slug"):
                g = g.dropna(subset=["return", "market_return"])
                if len(g) < 30:
                    continue
                # simple OLS beta
                cov = np.cov(g["return"], g["market_return"], ddof=1)
                beta = cov[0, 1] / cov[1, 1] if cov[1, 1] != 0 else np.nan
                beta_rows.append([slug, beta, len(g)])

    write_csv(root / "data" / "econ_betas.csv", ["slug", "beta_to_market", "n_obs"], beta_rows)

    # Top 10 by latest market cap
    top10 = []
    if "marketcap_usd" in df.columns:
        latest = df.dropna(subset=["marketcap_usd"]).sort_values("date").groupby("slug").tail(1)
        top10 = latest.sort_values("marketcap_usd", ascending=False).head(10)["slug"].tolist()

    # Granger causality (top 10 by latest market cap)
    granger_rows = []
    if top10:
        for slug in top10:
            g = df[df["slug"] == slug].sort_values("date")
            tests = [
                ("daily_active_addresses", "return"),
                ("social_volume_total", "return"),
                ("transaction_volume", "return"),
            ]
            for cause, target in tests:
                if cause not in g.columns or target not in g.columns:
                    continue
                series = g[[target, cause]].dropna()
                if len(series) < 50:
                    continue
                try:
                    res = grangercausalitytests(series, maxlag=3, verbose=False)
                    pvals = [res[i][0]["ssr_ftest"][1] for i in res]
                    granger_rows.append([slug, cause, target, min(pvals)])
                except Exception:
                    granger_rows.append([slug, cause, target, None])

    write_csv(root / "data" / "econ_granger.csv", ["slug", "cause", "target", "min_p_value"], granger_rows)

    # Cointegration (price vs DAA) for top 10
    coint_rows = []
    if top10 and "price_usd" in df.columns and "daily_active_addresses" in df.columns:
        for slug in top10:
            g = df[df["slug"] == slug].sort_values("date")
            series = g[["price_usd", "daily_active_addresses"]].dropna()
            if len(series) < 50:
                continue
            try:
                score, pval, _ = coint(series["price_usd"], series["daily_active_addresses"])
                coint_rows.append([slug, score, pval])
            except Exception:
                coint_rows.append([slug, None, None])

    write_csv(root / "data" / "econ_cointegration.csv", ["slug", "test_stat", "p_value"], coint_rows)

    # VAR on market-level aggregates (mean across assets)
    var_rows = []
    agg_cols = [c for c in ["return", "daily_active_addresses", "social_volume_total"] if c in df.columns]
    if len(agg_cols) >= 2:
        agg = df.groupby("date")[agg_cols].mean().dropna()
        if len(agg) > 60:
            try:
                model = VAR(agg)
                var_res = model.fit(maxlags=2)
                for param_name, coef in var_res.params.stack().items():
                    var_rows.append([param_name[0], param_name[1], coef])
            except Exception:
                pass

    write_csv(root / "data" / "econ_var.csv", ["equation", "parameter", "coef"], var_rows)

    # PCA on standardized metrics
    metric_cols = [c for c in df.columns if c not in ["date", "slug"]]
    metric_df = df[metric_cols].dropna(axis=1, how="all")
    metric_df = metric_df.dropna().copy()
    pca_rows = []
    if not metric_df.empty and metric_df.shape[1] >= 2:
        # standardize
        X = (metric_df - metric_df.mean()) / metric_df.std()
        X = X.replace([np.inf, -np.inf], np.nan).dropna()
        if len(X) > 50:
            u, s, vt = np.linalg.svd(X, full_matrices=False)
            explained = (s ** 2) / np.sum(s ** 2)
            for i, ratio in enumerate(explained[:10], start=1):
                pca_rows.append([f"PC{i}", ratio])

    write_csv(root / "data" / "econ_pca.csv", ["component", "explained_variance_ratio"], pca_rows)


if __name__ == "__main__":
    main()
