#!/usr/bin/env python3
import os
import subprocess
from pathlib import Path

AGENTS = [
    "agents/agent01_catalog.py",
    "agents/agent02_assets.py",
    "agents/agent03_coverage.py",
    "agents/agent04_price_returns.py",
    "agents/agent05_marketcap_volume.py",
    "agents/agent06_activity.py",
    "agents/agent07_network_growth.py",
    "agents/agent08_supply_holders.py",
    "agents/agent09_exchange_flows.py",
    "agents/agent10_whale.py",
    "agents/agent11_social.py",
    "agents/agent12_dev.py",
    "agents/agent13_feature_engineering.py",
    "agents/agent14_econometrics.py",
    "agents/agent15_excel_dashboard.py",
]


def run_agent(script: str) -> None:
    print(f"Running {script}...")
    env = os.environ.copy()
    env["PYTHONPATH"] = str(Path(__file__).resolve().parent)
    subprocess.run([".venv/bin/python", script], check=True, env=env)


def main():
    root = Path(__file__).resolve().parent
    for script in AGENTS:
        run_agent(str(root / script))
    print("Pipeline complete.")


if __name__ == "__main__":
    main()
