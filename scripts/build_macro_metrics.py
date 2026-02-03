from __future__ import annotations

import json

OUTPUT = "tmp/macro_metrics.json"

macro = {
    "fomc": {
        "date": "2026-01-28",
        "target_range": "3.50% - 3.75%",
        "source": "FOMC statement Jan 28, 2026",
    },
    "yields": {
        "dgs10": {"date": "2026-01-05", "value": 4.17, "source": "FRED DGS10"},
        "dgs2": {"date": "2026-01-05", "value": 4.24, "source": "FRED DGS2"},
    },
    "fx": {
        "usd_per_gbp": 1.3413,
        "date": "2026-01-09",
        "source": "FRED DEXUSUK",
    },
    "stablecoin_benchmarks": {
        "source": "Visa Onchain Analytics",
        "circulating_supply_usd": 250_000_000_000,
        "monthly_active_users": 47_000_000,
        "adjusted_30d_volume_usd": 817_500_000_000,
        "as_of": "2025-12",
    },
}

with open(OUTPUT, "w") as f:
    json.dump(macro, f, indent=2)

print(OUTPUT)
