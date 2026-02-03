#!/usr/bin/env python3
"""Compute MetaDAO launch counts and retention metrics using Codex + MetaDAO APIs.

Requires: CODEX_API_KEY env var (or --api-key argument)
Writes: metadao_valuation.xlsx (default)
"""

import argparse
import datetime as dt
import json
import os
import sys
import time
import urllib.request
from typing import Dict, List, Optional, Tuple

CODEX_URL = "https://graph.codex.io/graphql"
METADAO_TICKERS = "https://market-api.metadao.fi/api/tickers"
NETWORK_ID = 1399811149  # Solana

WINDOWS_DAYS = [7, 30, 90]
INVESTOR_WINDOW_HOURS = 48
PROJECT_ACTIVE_WINDOW_DAYS = 7  # window after N days to count project active


# -----------------------------
# HTTP helpers
# -----------------------------

def http_get(url: str, headers: Optional[Dict[str, str]] = None, timeout: int = 30) -> str:
    req = urllib.request.Request(url, headers=headers or {})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8")


def http_post_json(url: str, payload: Dict, headers: Dict[str, str], timeout: int = 30) -> Dict:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


# -----------------------------
# GraphQL queries
# -----------------------------

def gql_token_events(address: str, start_ts: int, end_ts: int, cursor: Optional[str]) -> str:
    cursor_part = f', cursor: "{cursor}"' if cursor else ""
    return (
        "query { "
        f"getTokenEvents(limit: 200{cursor_part}, "
        f"query: {{ networkId: {NETWORK_ID}, address: \"{address}\", timestamp: {{ from: {start_ts}, to: {end_ts} }} }} ) "
        "{ cursor items { timestamp maker eventType token0Address token1Address quoteToken "
        "data { ... on SwapEventData { amount0 amount1 amountNonLiquidityToken priceUsd priceUsdTotal } } } } }"
    )


def gql_lifecycle_events(address: str, cursor: Optional[str]) -> str:
    cursor_part = f', cursor: "{cursor}"' if cursor else ""
    return (
        "query { "
        f"tokenLifecycleEvents(limit: 200{cursor_part}, query: {{ networkId: {NETWORK_ID}, address: \"{address}\" }} ) "
        "{ cursor items { timestamp maker eventType } } }"
    )


# -----------------------------
# XSLX writer (minimal)
# -----------------------------

def _col_letter(idx: int) -> str:
    letters = ""
    while idx >= 0:
        idx, rem = divmod(idx, 26)
        letters = chr(65 + rem) + letters
        idx -= 1
    return letters


def _cell_xml(value):
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return "number", str(value)
    return "text", str(value)


def _sheet_xml(rows: List[List[Optional[object]]]) -> str:
    out = []
    out.append('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
    out.append('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">')
    out.append('<sheetData>')
    for r_idx, row in enumerate(rows, start=1):
        cell_xmls = []
        for c_idx, c in enumerate(row, start=1):
            if c is None:
                continue
            kind, val = _cell_xml(c)
            ref = f"{_col_letter(c_idx-1)}{r_idx}"
            if kind == "text":
                cell_xmls.append(f'<c r="{ref}" t="inlineStr"><is><t>{val}</t></is></c>')
            else:
                cell_xmls.append(f'<c r="{ref}"><v>{val}</v></c>')
        out.append(f'<row r="{r_idx}">' + ''.join(cell_xmls) + '</row>')
    out.append('</sheetData>')
    out.append('</worksheet>')
    return "\n".join(out)


def write_xlsx(path: str, sheets: List[Tuple[str, List[List[Optional[object]]]]]) -> None:
    import zipfile

    with zipfile.ZipFile(path, 'w', compression=zipfile.ZIP_DEFLATED) as z:
        # Content types
        ct = [
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
            '<Default Extension="xml" ContentType="application/xml"/>',
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
        ]
        for i in range(1, len(sheets) + 1):
            ct.append(f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>')
        ct.append('<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>')
        ct.append('</Types>')
        z.writestr('[Content_Types].xml', "\n".join(ct))

        # _rels/.rels
        rels = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n'
            '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>\n'
            '</Relationships>'
        )
        z.writestr('_rels/.rels', rels)

        # workbook.xml
        wb = [
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
            '<sheets>',
        ]
        for i, (name, _rows) in enumerate(sheets, start=1):
            wb.append(f'<sheet name="{name}" sheetId="{i}" r:id="rId{i}"/>')
        wb.append('</sheets>')
        wb.append('</workbook>')
        z.writestr('xl/workbook.xml', "\n".join(wb))

        # workbook rels
        wb_rels = [
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        ]
        for i in range(1, len(sheets) + 1):
            wb_rels.append(f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>')
        wb_rels.append(f'<Relationship Id="rId{len(sheets)+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>')
        wb_rels.append('</Relationships>')
        z.writestr('xl/_rels/workbook.xml.rels', "\n".join(wb_rels))

        # styles.xml (minimal)
        styles = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            '<fonts count="1"><font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/></font></fonts>'
            '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
            '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>'
            '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
            '<dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium9" defaultPivotStyle="PivotStyleLight16"/>'
            '</styleSheet>'
        )
        z.writestr('xl/styles.xml', styles)

        # worksheets
        for i, (_name, rows) in enumerate(sheets, start=1):
            z.writestr(f'xl/worksheets/sheet{i}.xml', _sheet_xml(rows))


# -----------------------------
# Core logic
# -----------------------------

def fetch_tickers() -> List[Dict]:
    raw = http_get(METADAO_TICKERS, headers={"User-Agent": "Mozilla/5.0"})
    return json.loads(raw)


def graphql_request(query: str, api_key: str) -> Dict:
    headers = {
        "Authorization": api_key,
        "Content-Type": "application/json",
    }
    payload = {"query": query}
    return http_post_json(CODEX_URL, payload, headers)


def paginate_lifecycle(address: str, api_key: str) -> List[Dict]:
    cursor = None
    items: List[Dict] = []
    for _ in range(50):
        q = gql_lifecycle_events(address, cursor)
        data = graphql_request(q, api_key)
        if "errors" in data:
            raise RuntimeError(data["errors"])
        conn = data["data"]["tokenLifecycleEvents"]
        items.extend(conn["items"])
        cursor = conn.get("cursor")
        if not cursor:
            break
        time.sleep(0.1)
    return items


def paginate_events(address: str, api_key: str, start_ts: int, end_ts: int) -> List[Dict]:
    cursor = None
    items: List[Dict] = []
    for _ in range(100):
        q = gql_token_events(address, start_ts, end_ts, cursor)
        data = graphql_request(q, api_key)
        if "errors" in data:
            raise RuntimeError(data["errors"])
        conn = data["data"]["getTokenEvents"]
        items.extend(conn["items"])
        cursor = conn.get("cursor")
        if not cursor:
            break
        time.sleep(0.1)
    return items


def compute_metrics(tokens: List[Dict], api_key: str, start_ts: int, end_ts: int) -> Dict:
    results = {
        "launches": [],
        "investor": [],
        "trader": [],
        "project": [],
        "founder": [],
        "notes": [],
    }

    # per token launch discovery
    for t in tokens:
        addr = t.get("base_currency")
        symbol = t.get("base_symbol")
        if not addr:
            continue

        lifecycle = paginate_lifecycle(addr, api_key)
        mints = [e for e in lifecycle if e.get("eventType") == "MINT"]
        launch_ts = min((e.get("timestamp") for e in mints if e.get("timestamp")), default=None)
        founder = None
        if mints:
            # choose maker if available
            for e in sorted(mints, key=lambda x: x.get("timestamp", 0)):
                if e.get("maker"):
                    founder = e.get("maker")
                    break
        launch_source = "MINT" if launch_ts else "first_swap"

        # If no MINT, approximate launch by earliest swap in last 12 months
        if not launch_ts:
            swaps = paginate_events(addr, api_key, start_ts, end_ts)
            swap_ts = [e.get("timestamp") for e in swaps if e.get("timestamp")]
            launch_ts = min(swap_ts, default=None)

        results["launches"].append({
            "token": addr,
            "symbol": symbol,
            "launch_ts": launch_ts,
            "launch_source": launch_source,
            "founder": founder,
        })

        if not launch_ts:
            results["notes"].append({
                "token": addr,
                "note": "No MINT or swap events found in range; launch timestamp unavailable.",
            })
            continue

        # Only evaluate tokens launched within the last 12 months
        if not (start_ts <= launch_ts <= end_ts):
            continue

        # Fetch swaps from launch to launch+90d (or end_ts)
        max_end = min(end_ts, launch_ts + 90 * 86400)
        events = paginate_events(addr, api_key, launch_ts, max_end)

        # Prepare per-wallet aggregates
        buys_48h = {}
        sells_by_window = {d: {} for d in WINDOWS_DAYS}
        trades_by_window = {d: set() for d in WINDOWS_DAYS}
        trades_48h = set()

        for e in events:
            if e.get("eventType") != "Swap":
                continue
            ts = e.get("timestamp")
            maker = e.get("maker")
            if not ts or not maker:
                continue
            data = e.get("data") or {}
            amount0 = data.get("amount0")
            amount1 = data.get("amount1")
            token0 = e.get("token0Address")
            token1 = e.get("token1Address")

            token_amt = None
            if token0 == addr and amount0 is not None:
                token_amt = int(amount0)
            elif token1 == addr and amount1 is not None:
                token_amt = int(amount1)

            if token_amt is None:
                continue

            # Buy if token out of pool (negative amount); sell if positive
            buy_amt = -token_amt if token_amt < 0 else 0
            sell_amt = token_amt if token_amt > 0 else 0

            if ts <= launch_ts + INVESTOR_WINDOW_HOURS * 3600:
                trades_48h.add(maker)
                if buy_amt > 0:
                    buys_48h[maker] = buys_48h.get(maker, 0) + buy_amt

            for d in WINDOWS_DAYS:
                window_end = launch_ts + d * 86400
                if ts <= window_end:
                    if sell_amt > 0:
                        sells_by_window[d][maker] = sells_by_window[d].get(maker, 0) + sell_amt
                if ts >= (launch_ts + INVESTOR_WINDOW_HOURS * 3600) and ts <= window_end:
                    trades_by_window[d].add(maker)

        # Investor cohort
        investor_wallets = set(buys_48h.keys())
        investor_metrics = {
            "token": addr,
            "symbol": symbol,
            "cohort_size": len(investor_wallets),
        }
        for d in WINDOWS_DAYS:
            retained = investor_wallets.intersection(trades_by_window[d])
            retained_no_sell = set()
            for w in retained:
                bought = buys_48h.get(w, 0)
                sold = sells_by_window[d].get(w, 0)
                if bought > 0 and sold / bought <= 0.10:
                    retained_no_sell.add(w)
            investor_metrics[f"retained_{d}d"] = len(retained)
            investor_metrics[f"retained_{d}d_no_sell_gt10"] = len(retained_no_sell)
        results["investor"].append(investor_metrics)

        # Trader cohort
        trader_wallets = set(trades_48h)
        trader_metrics = {
            "token": addr,
            "symbol": symbol,
            "cohort_size": len(trader_wallets),
        }
        for d in WINDOWS_DAYS:
            retained = trader_wallets.intersection(trades_by_window[d])
            trader_metrics[f"retained_{d}d"] = len(retained)
        results["trader"].append(trader_metrics)

        # Project retention
        project_metrics = {
            "token": addr,
            "symbol": symbol,
        }
        for d in WINDOWS_DAYS:
            window_start = launch_ts + d * 86400
            window_end = window_start + PROJECT_ACTIVE_WINDOW_DAYS * 86400
            active = any(
                e.get("eventType") == "Swap" and e.get("timestamp") and window_start <= e["timestamp"] <= window_end
                for e in events
            )
            project_metrics[f"active_{d}d"] = int(active)
        results["project"].append(project_metrics)

    # Founder retention (requires founder wallet)
    founders = {}
    for row in results["launches"]:
        if row["founder"]:
            founders.setdefault(row["founder"], []).append(row["launch_ts"])
    founder_rows = []
    for founder, ts_list in founders.items():
        ts_list = sorted([t for t in ts_list if t is not None])
        first = ts_list[0] if ts_list else None
        r = {"founder": founder, "first_launch_ts": first}
        for d in WINDOWS_DAYS:
            window_end = first + d * 86400 if first else None
            r[f"relaunch_within_{d}d"] = int(any(t for t in ts_list[1:] if t <= window_end)) if window_end else 0
        founder_rows.append(r)
    results["founder"] = founder_rows

    return results


# -----------------------------
# Main
# -----------------------------

def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--api-key", help="Codex API key (or set CODEX_API_KEY)")
    parser.add_argument("--out", default="/Users/joel-research/Documents/New project/metadao_valuation.xlsx")
    args = parser.parse_args()

    api_key = args.api_key or os.environ.get("CODEX_API_KEY")
    if not api_key:
        print("Missing API key. Provide --api-key or set CODEX_API_KEY.", file=sys.stderr)
        return 1

    # time window: last 12 months
    now = dt.datetime.utcnow()
    start = now - dt.timedelta(days=365)
    start_ts = int(start.timestamp())
    end_ts = int(now.timestamp())

    tickers = fetch_tickers()
    tokens = []
    seen = set()
    for t in tickers:
        addr = t.get("base_currency")
        if not addr or addr in seen:
            continue
        seen.add(addr)
        tokens.append(t)

    results = compute_metrics(tokens, api_key, start_ts, end_ts)

    # Build sheets
    launches_rows = [["Token", "Symbol", "Launch TS", "Launch Date (UTC)", "Launch Source", "Founder"]]
    for row in results["launches"]:
        ts = row["launch_ts"]
        dt_str = dt.datetime.utcfromtimestamp(ts).isoformat() if ts else ""
        launches_rows.append([row["token"], row["symbol"], ts or "", dt_str, row["launch_source"], row["founder"] or ""])

    investor_rows = [["Token", "Symbol", "Cohort Size", "Retained 7d", "Retained 7d (no sell >10%)", "Retained 30d", "Retained 30d (no sell >10%)", "Retained 90d", "Retained 90d (no sell >10%)"]]
    for row in results["investor"]:
        investor_rows.append([
            row["token"], row["symbol"], row.get("cohort_size", 0),
            row.get("retained_7d", 0), row.get("retained_7d_no_sell_gt10", 0),
            row.get("retained_30d", 0), row.get("retained_30d_no_sell_gt10", 0),
            row.get("retained_90d", 0), row.get("retained_90d_no_sell_gt10", 0),
        ])

    trader_rows = [["Token", "Symbol", "Cohort Size", "Retained 7d", "Retained 30d", "Retained 90d"]]
    for row in results["trader"]:
        trader_rows.append([
            row["token"], row["symbol"], row.get("cohort_size", 0),
            row.get("retained_7d", 0), row.get("retained_30d", 0), row.get("retained_90d", 0),
        ])

    project_rows = [["Token", "Symbol", "Active @7d", "Active @30d", "Active @90d"]]
    for row in results["project"]:
        project_rows.append([
            row["token"], row["symbol"], row.get("active_7d", 0), row.get("active_30d", 0), row.get("active_90d", 0),
        ])

    founder_rows = [["Founder", "First Launch TS", "Relaunch within 7d", "Relaunch within 30d", "Relaunch within 90d"]]
    for row in results["founder"]:
        founder_rows.append([
            row.get("founder", ""), row.get("first_launch_ts", ""),
            row.get("relaunch_within_7d", 0), row.get("relaunch_within_30d", 0), row.get("relaunch_within_90d", 0),
        ])

    notes_rows = [["Token", "Note"]]
    for n in results["notes"]:
        notes_rows.append([n.get("token", ""), n.get("note", "")])
    notes_rows.append(["Assumptions", "Investor cohort = wallets that bought within first 48h after launch. Retention = any trade after 48h and before day N. No-sell >10% uses sells within day N vs buys in first 48h. Project active = any swap between day N and day N+7."])

    sheets = [
        ("Launches", launches_rows),
        ("Retention_Investor", investor_rows),
        ("Retention_Trader", trader_rows),
        ("Retention_Project", project_rows),
        ("Retention_Founder", founder_rows),
        ("Notes", notes_rows),
    ]

    write_xlsx(args.out, sheets)
    print(f"Wrote {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
