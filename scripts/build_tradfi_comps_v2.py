from __future__ import annotations

import json

OUTPUT = "tmp/tradfi_comps_v2.json"

# USD/GBP conversion from FRED DEXUSUK (2026-01-09)
USD_PER_GBP = 1.3413

comps = [
    {
        "company": "CME Group",
        "market_cap_b": 104.19,
        "market_cap_date": "2026-01",
        "revenue_b": 6.10,
        "fiscal_year": "FY2024",
        "revenue_currency": "USD",
        "source_revenue": "CME 2024 results",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Intercontinental Exchange",
        "market_cap_b": 99.47,
        "market_cap_date": "2026-02",
        "revenue_b": 9.30,
        "fiscal_year": "FY2024",
        "revenue_currency": "USD",
        "source_revenue": "ICE 2024 results",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Nasdaq",
        "market_cap_b": 55.59,
        "market_cap_date": "2026-02",
        "revenue_b": 4.649,
        "fiscal_year": "FY2024",
        "revenue_currency": "USD",
        "source_revenue": "Nasdaq 2024 results",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Cboe Global Markets",
        "market_cap_b": 27.98,
        "market_cap_date": "2026-02",
        "revenue_b": 2.10,
        "fiscal_year": "FY2024",
        "revenue_currency": "USD",
        "source_revenue": "Cboe 2024 results",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "London Stock Exchange Group",
        "market_cap_b": 56.43,
        "market_cap_date": "2026-01",
        "revenue_b": round(8.858 * USD_PER_GBP, 3),
        "fiscal_year": "FY2024",
        "revenue_currency": "GBP->USD",
        "source_revenue": "LSEG 2024 results (total income GBP 8.858B)",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Charles Schwab",
        "market_cap_b": 188.27,
        "market_cap_date": "2026-01",
        "revenue_b": 19.606,
        "fiscal_year": "FY2024",
        "revenue_currency": "USD",
        "source_revenue": "Schwab 2024 results",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Interactive Brokers",
        "market_cap_b": 127.95,
        "market_cap_date": "2026-02",
        "revenue_b": 5.185,
        "fiscal_year": "FY2024",
        "revenue_currency": "USD",
        "source_revenue": "Macrotrends (2024 revenue)",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Coinbase",
        "market_cap_b": 52.51,
        "market_cap_date": "2026-02",
        "revenue_b": 6.60,
        "fiscal_year": "FY2024",
        "revenue_currency": "USD",
        "source_revenue": "Coinbase 2024 shareholder letter",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Visa",
        "market_cap_b": 666.02,
        "market_cap_date": "2026-02",
        "revenue_b": 40.00,
        "fiscal_year": "FY2025",
        "revenue_currency": "USD",
        "source_revenue": "Visa 2025 annual report",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Mastercard",
        "market_cap_b": 481.37,
        "market_cap_date": "2026-02",
        "revenue_b": 28.167,
        "fiscal_year": "FY2024",
        "revenue_currency": "USD",
        "source_revenue": "Mastercard 2024 10-K",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "PayPal",
        "market_cap_b": 58.59,
        "market_cap_date": "2026-02",
        "revenue_b": 31.797,
        "fiscal_year": "FY2024",
        "revenue_currency": "USD",
        "source_revenue": "PayPal 2024 10-K",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Block",
        "market_cap_b": 39.34,
        "market_cap_date": "2026-02",
        "revenue_b": 24.121,
        "fiscal_year": "FY2024",
        "revenue_currency": "USD",
        "source_revenue": "TradingView (10-K summary)",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Electronic Arts",
        "market_cap_b": 51.07,
        "market_cap_date": "2026-02",
        "revenue_b": 7.463,
        "fiscal_year": "FY2025",
        "revenue_currency": "USD",
        "source_revenue": "EA FY2025 10-K",
        "source_market_cap": "CompaniesMarketCap",
    },
    {
        "company": "Take-Two Interactive",
        "market_cap_b": 45.18,
        "market_cap_date": "2026-02",
        "revenue_b": 5.6336,
        "fiscal_year": "FY2025",
        "revenue_currency": "USD",
        "source_revenue": "Take-Two FY2025 results",
        "source_market_cap": "CompaniesMarketCap",
    },
]

for row in comps:
    row["ps"] = row["market_cap_b"] / row["revenue_b"] if row["revenue_b"] else 0.0

out = {
    "fx": {"usd_per_gbp": USD_PER_GBP, "source": "FRED DEXUSUK 2026-01-09"},
    "comps": comps,
}

with open(OUTPUT, "w") as f:
    json.dump(out, f, indent=2)

print(OUTPUT)
