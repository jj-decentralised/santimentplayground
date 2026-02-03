#!/usr/bin/env python3
from pathlib import Path

import pandas as pd
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parents[1]
INPUT_XLSX = ROOT / "output" / "top100_decline_since_2025-01-01.xlsx"
OUTPUT_PDF = ROOT / "output" / "top100_decline_since_2025-01-01.pdf"


def main() -> None:
    if not INPUT_XLSX.exists():
        raise SystemExit(f"Missing {INPUT_XLSX}")

    df = pd.read_excel(INPUT_XLSX, sheet_name="Declines")
    if df.empty:
        raise SystemExit("Declines sheet is empty")

    df["date"] = pd.to_datetime(df["date"])
    df = df.set_index("date").sort_index()

    # Plot
    plt.figure(figsize=(14, 8))
    ax = plt.gca()

    for col in df.columns:
        ax.plot(df.index, df[col], color="#94a3b8", linewidth=0.7, alpha=0.35)

    # Median line for context
    median = df.median(axis=1, skipna=True)
    ax.plot(df.index, median, color="#1f2937", linewidth=2.0, label="Median")

    ax.axhline(0, color="#111827", linewidth=0.8, alpha=0.6)
    ax.set_title("Top 100 Tokens: % Change Since 2025-01-01", fontsize=14)
    ax.set_xlabel("Date")
    ax.set_ylabel("% Change")
    ax.grid(True, linestyle="--", linewidth=0.4, alpha=0.4)
    ax.legend(loc="upper left")

    plt.tight_layout()
    plt.savefig(OUTPUT_PDF, format="pdf")
    print(f"Wrote: {OUTPUT_PDF}")


if __name__ == "__main__":
    main()
