#!/usr/bin/env python3
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path


AGENTS = [
    "agents/agent16_holder_rights_catalog.py",
    "agents/agent17_holder_rights_metrics.py",
    "agents/agent18_holder_rights_analysis.py",
    "agents/agent19_holder_rights_site_data.py",
]


def run_agent(script: str, extra_args: list[str] | None = None) -> None:
    root = Path(__file__).resolve().parents[1]
    env = os.environ.copy()
    env["PYTHONPATH"] = str(root)
    cmd = [str(root / ".venv" / "bin" / "python"), str(root / script)]
    if extra_args:
        cmd.extend(extra_args)
    subprocess.run(cmd, check=True, env=env)


def main() -> None:
    extra_args = []
    if "--force" in sys.argv:
        extra_args = ["--force"]

    for script in AGENTS:
        print(f"Running {script}...")
        if script.endswith("agent17_holder_rights_metrics.py"):
            run_agent(script, extra_args=extra_args)
        else:
            run_agent(script)
    print("Holder rights pipeline complete.")


if __name__ == "__main__":
    main()
