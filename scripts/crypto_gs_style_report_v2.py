from __future__ import annotations

from reportlab.lib.pagesizes import LETTER
from reportlab.lib.units import inch
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.graphics.shapes import Drawing, String
from reportlab.graphics.charts.lineplots import LinePlot
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.widgets.markers import makeMarker
from datetime import datetime
import json
import os

OUTPUT_PATH = "output/pdf/crypto_gs_style_report_v2.pdf"

# ------------------------------
# Helpers
# ------------------------------

def usd_fmt(x: float) -> str:
    x = float(x)
    if x >= 1e12:
        return f"${x/1e12:.2f}T"
    if x >= 1e9:
        return f"${x/1e9:.2f}B"
    if x >= 1e6:
        return f"${x/1e6:.2f}M"
    if x >= 1e3:
        return f"${x/1e3:.2f}K"
    return f"${x:,.0f}"


def pct_fmt(x: float) -> str:
    return f"{x*100:.1f}%"


def add_table(data, col_widths, font_size=9):
    table = Table(data, colWidths=col_widths)
    table.setStyle(TableStyle([
        ('FONT', (0,0), (-1,0), 'Helvetica-Bold', font_size),
        ('FONT', (0,1), (-1,-1), 'Helvetica', font_size),
        ('BACKGROUND', (0,0), (-1,0), colors.lightgrey),
        ('GRID', (0,0), (-1,-1), 0.3, colors.grey),
        ('ALIGN', (1,1), (-1,-1), 'RIGHT'),
    ]))
    return table


def on_page(canvas, doc):
    page_num = canvas.getPageNumber()
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.grey)
    canvas.drawRightString(7.7 * inch, 0.5 * inch, f"Page {page_num}")


# ------------------------------
# Load data
# ------------------------------

with open('tmp/crypto_metrics_v2.json') as f:
    crypto = json.load(f)

with open('tmp/tradfi_comps_v2.json') as f:
    tradfi = json.load(f)

with open('tmp/macro_metrics.json') as f:
    macro = json.load(f)

# ------------------------------
# Build PDF
# ------------------------------

os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='TitleBig', fontName='Helvetica-Bold', fontSize=20, leading=24, spaceAfter=10))
styles.add(ParagraphStyle(name='H1', fontName='Helvetica-Bold', fontSize=13, leading=16, spaceAfter=6))
styles.add(ParagraphStyle(name='H2', fontName='Helvetica-Bold', fontSize=11, leading=14, spaceAfter=4))
styles.add(ParagraphStyle(name='Body', fontName='Helvetica', fontSize=10, leading=14))
styles.add(ParagraphStyle(name='Small', fontName='Helvetica', fontSize=8.5, leading=12))

story = []

# Cover page
story.append(Paragraph("Crypto Revenue vs Valuation: Analyst-Style Note", styles['TitleBig']))
story.append(Paragraph("Prepared Feb 3, 2026. Public-source analysis only. Not investment advice.", styles['Body']))
story.append(Spacer(1, 0.2 * inch))

callouts = [
    "Large and persistent protocol fee generation coexists with materially lower valuation multiples than in listed market infrastructure firms.",
    "Stablecoin and RWA-linked cashflows dominate the fee pool, while long-tail apps generate limited revenue relative to implied valuations.",
    "Concentration risk is extreme: top protocols capture the majority of fees and revenue across windows.",
    "Multiples are highly sensitive to run-rate assumptions; small changes in fee durability materially alter valuation signals.",
]

story.append(Paragraph("Key Callouts", styles['H1']))
for pt in callouts:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(PageBreak())

# Executive Summary
story.append(Paragraph("Executive Summary", styles['H1']))

window_30 = crypto['windows']['30d']
window_365 = crypto['windows']['365d']

exec_points = [
    f"Fees over the last 30 days were {usd_fmt(window_30['totals']['fees'])}; revenues were {usd_fmt(window_30['totals']['revenue'])}.",
    f"Over the last 12 months, fees totaled {usd_fmt(window_365['totals']['fees'])} and revenue {usd_fmt(window_365['totals']['revenue'])}.",
    f"Top-10 protocols captured {pct_fmt(window_30['concentration']['fees']['top10_share'])} of fees and {pct_fmt(window_30['concentration']['revenue']['top10_share'])} of revenue (30d).",
    "Stablecoin/RWA-linked protocols generate most cashflow, and non-stablecoin revenue sources remain comparatively thin.",
    "Traditional market infrastructure firms trade at materially higher P/S multiples than most fee-rich crypto protocols.",
]
for pt in exec_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(PageBreak())

# Methodology
story.append(Paragraph("Methodology and Definitions", styles['H1']))
method = [
    "Fees and revenue follow DefiLlama definitions: fees are total user-paid fees; revenue is the subset retained by the protocol (treasury, team, tokenholders).",
    "Market cap uses circulating-supply methodology (CoinGecko and CoinMarketCap definitions).",
    "Run-rate multiples annualize fees/revenue from 30d, 90d, 180d, and 365d windows (annualized = window_total * 365 / days).",
    "Category mapping uses rule-based classification; coverage is strongest for higher-fee protocols and may be incomplete for long-tail projects.",
    "Market cap time series is derived from Santiment data for matched protocol slugs and may not include all protocols in the fee dataset.",
]
for pt in method:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(PageBreak())

# Macro Context
story.append(Paragraph("Macro Discount-Rate Context", styles['H1']))

fomc = macro['fomc']
yields = macro['yields']

macro_points = [
    f"FOMC target range (Jan 28, 2026): {fomc['target_range']}",
    f"10-year Treasury yield (DGS10) on {yields['dgs10']['date']}: {yields['dgs10']['value']:.2f}%",
    f"2-year Treasury yield (DGS2) on {yields['dgs2']['date']}: {yields['dgs2']['value']:.2f}%",
    "Higher risk-free rates compress long-duration and high-uncertainty cashflows more than near-term, contractual cashflows.",
]
for pt in macro_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(PageBreak())

# Crypto totals by window
story.append(Paragraph("Crypto Fee and Revenue Totals by Window", styles['H1']))

totals_table = [["Window", "Fees", "Revenue", "Fees (annualized)", "Revenue (annualized)"]]
for days in [30, 90, 180, 365]:
    win = crypto['windows'][f"{days}d"]
    fees = win['totals']['fees']
    rev = win['totals']['revenue']
    ann_fees = fees * (365.0 / days)
    ann_rev = rev * (365.0 / days)
    totals_table.append([
        f"{days}d",
        usd_fmt(fees),
        usd_fmt(rev),
        usd_fmt(ann_fees),
        usd_fmt(ann_rev),
    ])

story.append(add_table(totals_table, [1.0*inch, 1.5*inch, 1.5*inch, 1.5*inch, 1.5*inch], 9))

story.append(PageBreak())

# Monthly Fees vs Revenue chart
story.append(Paragraph("Monthly Fees vs Revenue (12 months)", styles['H1']))

monthly = crypto['monthly_series']
months = [m['month'] for m in monthly]
fees_series = [m['fees']/1e9 for m in monthly]
rev_series = [m['revenue']/1e9 for m in monthly]

chart_width = 6.6 * inch
chart_height = 2.8 * inch

line_chart = Drawing(chart_width, chart_height)
plot = LinePlot()
plot.x = 40
plot.y = 20
plot.width = chart_width - 60
plot.height = chart_height - 40
plot.data = [list(zip(range(len(months)), fees_series)), list(zip(range(len(months)), rev_series))]
plot.lines[0].strokeColor = colors.black
plot.lines[0].symbol = makeMarker('Circle')
plot.lines[0].symbol.size = 3
plot.lines[1].strokeColor = colors.gray
plot.lines[1].symbol = makeMarker('Square')
plot.lines[1].symbol.size = 3
plot.xValueAxis.visible = False
plot.yValueAxis.valueMin = 0
plot.yValueAxis.valueMax = max(fees_series) * 1.15 if fees_series else 1
plot.yValueAxis.labelTextFormat = '%.0fB'
line_chart.add(plot)
line_chart.add(String(45, chart_height-15, "Fees (black) vs Revenue (gray), USD billions", fontSize=9))

story.append(line_chart)

story.append(PageBreak())

# Market cap vs fees ratio (PF ratio) chart
story.append(Paragraph("Aggregate Valuation vs Fees (P/F Ratio)", styles['H1']))

pf_series = [m['pf_ratio'] for m in monthly]

pf_chart = Drawing(chart_width, chart_height)
plot2 = LinePlot()
plot2.x = 40
plot2.y = 20
plot2.width = chart_width - 60
plot2.height = chart_height - 40
plot2.data = [list(zip(range(len(months)), pf_series))]
plot2.lines[0].strokeColor = colors.black
plot2.lines[0].symbol = makeMarker('Circle')
plot2.lines[0].symbol.size = 3
plot2.xValueAxis.visible = False
plot2.yValueAxis.valueMin = 0
plot2.yValueAxis.valueMax = max(pf_series) * 1.15 if pf_series else 1
plot2.yValueAxis.labelTextFormat = '%.0f'

pf_chart.add(plot2)
pf_chart.add(String(45, chart_height-15, "Aggregate market cap / annualized fees", fontSize=9))

story.append(pf_chart)

story.append(PageBreak())

# Concentration metrics
story.append(Paragraph("Concentration Metrics", styles['H1']))

con_table = [["Window", "Fees Top5", "Fees Top10", "Fees HHI", "Fees Gini", "Rev Top5", "Rev Top10", "Rev HHI", "Rev Gini"]]
for days in [30, 90, 180, 365]:
    win = crypto['windows'][f"{days}d"]
    fcon = win['concentration']['fees']
    rcon = win['concentration']['revenue']
    con_table.append([
        f"{days}d",
        pct_fmt(fcon['top5_share']),
        pct_fmt(fcon['top10_share']),
        f"{fcon['hhi']:.3f}",
        f"{fcon['gini']:.3f}",
        pct_fmt(rcon['top5_share']),
        pct_fmt(rcon['top10_share']),
        f"{rcon['hhi']:.3f}",
        f"{rcon['gini']:.3f}",
    ])

story.append(add_table(con_table, [0.8*inch, 0.9*inch, 0.9*inch, 0.8*inch, 0.8*inch, 0.9*inch, 0.9*inch, 0.8*inch, 0.8*inch], 8))

story.append(PageBreak())

# Category mix
story.append(Paragraph("Category Mix (30d and 365d)", styles['H1']))

cat_30 = crypto['windows']['30d']['category_totals']
cat_365 = crypto['windows']['365d']['category_totals']

cats = sorted(cat_30['fees'].items(), key=lambda x: x[1], reverse=True)

cat_table = [["Category", "Fees 30d", "Fees Share 30d", "Fees 365d", "Fees Share 365d"]]
fees_30_total = crypto['windows']['30d']['totals']['fees']
fees_365_total = crypto['windows']['365d']['totals']['fees']
for cat, val in cats:
    fees_365 = cat_365['fees'].get(cat, 0.0)
    cat_table.append([
        cat,
        usd_fmt(val),
        pct_fmt(val / fees_30_total if fees_30_total else 0),
        usd_fmt(fees_365),
        pct_fmt(fees_365 / fees_365_total if fees_365_total else 0),
    ])

story.append(add_table(cat_table, [1.7*inch, 1.2*inch, 1.1*inch, 1.2*inch, 1.1*inch], 8.5))

story.append(PageBreak())

# Category fees bar chart (30d)
story.append(Paragraph("Category Fees (30d)", styles['H1']))

bar_chart = Drawing(chart_width, chart_height)
bar = VerticalBarChart()
bar.x = 40
bar.y = 20
bar.height = chart_height - 40
bar.width = chart_width - 60
bar.data = [[v/1e9 for _, v in cats]]
bar.categoryAxis.categoryNames = [c for c, _ in cats]
bar.categoryAxis.labels.boxAnchor = 'ne'
bar.categoryAxis.labels.angle = 30
bar.valueAxis.valueMin = 0
bar.valueAxis.valueMax = max(v for _, v in cats)/1e9 * 1.2 if cats else 1
bar.valueAxis.valueSteps = [0,1,2,3,4,5,6,7]
bar.bars[0].fillColor = colors.black
bar_chart.add(bar)
bar_chart.add(String(45, chart_height-15, "Fees by category, USD billions (30d)", fontSize=9))

story.append(bar_chart)

story.append(PageBreak())

# Multiples distribution by sector (P/F 30d)
story.append(Paragraph("P/F Distribution by Sector (30d run-rate)", styles['H1']))

pf_stats = crypto['multiples']['30d']['by_category']

pf_table = [["Category", "Count", "P10", "P25", "Median", "P75", "P90"]]
for cat, stats in sorted(pf_stats.items(), key=lambda x: x[0]):
    s = stats['pf']
    if s['count'] == 0:
        continue
    pf_table.append([
        cat, str(s['count']), f"{s['p10']:.1f}x", f"{s['p25']:.1f}x", f"{s['median']:.1f}x", f"{s['p75']:.1f}x", f"{s['p90']:.1f}x"
    ])

story.append(add_table(pf_table, [1.7*inch, 0.8*inch, 0.8*inch, 0.8*inch, 0.9*inch, 0.8*inch, 0.8*inch], 8.5))

story.append(PageBreak())

# Multiples distribution by sector (P/Revenue 30d)
story.append(Paragraph("P/Revenue Distribution by Sector (30d run-rate)", styles['H1']))

pr_stats = crypto['multiples']['30d']['by_category']

pr_table = [["Category", "Count", "P10", "P25", "Median", "P75", "P90"]]
for cat, stats in sorted(pr_stats.items(), key=lambda x: x[0]):
    s = stats['pr']
    if s['count'] == 0:
        continue
    pr_table.append([
        cat, str(s['count']), f"{s['p10']:.1f}x", f"{s['p25']:.1f}x", f"{s['median']:.1f}x", f"{s['p75']:.1f}x", f"{s['p90']:.1f}x"
    ])

story.append(add_table(pr_table, [1.7*inch, 0.8*inch, 0.8*inch, 0.8*inch, 0.9*inch, 0.8*inch, 0.8*inch], 8.5))

story.append(PageBreak())

# Multiples distribution by sector (P/F 365d)
story.append(Paragraph("P/F Distribution by Sector (365d run-rate)", styles['H1']))

pf_stats_365 = crypto['multiples']['365d']['by_category']

pf_table_365 = [["Category", "Count", "P10", "P25", "Median", "P75", "P90"]]
for cat, stats in sorted(pf_stats_365.items(), key=lambda x: x[0]):
    s = stats['pf']
    if s['count'] == 0:
        continue
    pf_table_365.append([
        cat, str(s['count']), f"{s['p10']:.1f}x", f"{s['p25']:.1f}x", f"{s['median']:.1f}x", f"{s['p75']:.1f}x", f"{s['p90']:.1f}x"
    ])

story.append(add_table(pf_table_365, [1.7*inch, 0.8*inch, 0.8*inch, 0.8*inch, 0.9*inch, 0.8*inch, 0.8*inch], 8.5))

story.append(PageBreak())

# Multiples distribution by sector (P/Revenue 365d)
story.append(Paragraph("P/Revenue Distribution by Sector (365d run-rate)", styles['H1']))

pr_stats_365 = crypto['multiples']['365d']['by_category']

pr_table_365 = [["Category", "Count", "P10", "P25", "Median", "P75", "P90"]]
for cat, stats in sorted(pr_stats_365.items(), key=lambda x: x[0]):
    s = stats['pr']
    if s['count'] == 0:
        continue
    pr_table_365.append([
        cat, str(s['count']), f"{s['p10']:.1f}x", f"{s['p25']:.1f}x", f"{s['median']:.1f}x", f"{s['p75']:.1f}x", f"{s['p90']:.1f}x"
    ])

story.append(add_table(pr_table_365, [1.7*inch, 0.8*inch, 0.8*inch, 0.8*inch, 0.9*inch, 0.8*inch, 0.8*inch], 8.5))

story.append(PageBreak())

# Top 25 by fees (30d)
story.append(Paragraph("Top 25 Protocols by Fees (30d)", styles['H1']))

fees_top = crypto['windows']['30d']['top_fees']
fees_table = [["Protocol", "Fees (30d)", "Category"]]
for ent, val in fees_top:
    fees_table.append([ent, usd_fmt(val), "" ])

# add category from mapping
cat_lookup = {m['entity_id']: m['category'] for m in crypto['category_mapping_top']}
for i in range(1, len(fees_table)):
    ent = fees_table[i][0]
    fees_table[i][2] = cat_lookup.get(ent, "Other")

story.append(add_table(fees_table, [2.5*inch, 1.2*inch, 1.3*inch], 8.5))

story.append(PageBreak())

# Top 25 by revenue (30d)
story.append(Paragraph("Top 25 Protocols by Revenue (30d)", styles['H1']))

rev_top = crypto['windows']['30d']['top_revenue']
rev_table = [["Protocol", "Revenue (30d)", "Category"]]
for ent, val in rev_top:
    rev_table.append([ent, usd_fmt(val), cat_lookup.get(ent, "Other")])

story.append(add_table(rev_table, [2.5*inch, 1.2*inch, 1.3*inch], 8.5))

story.append(PageBreak())

# Sensitivity table (P/F) for top 10 by fees
story.append(Paragraph("Sensitivity: P/F Under Run-Rate Scenarios", styles['H1']))

by_protocol = crypto['multiples']['30d']['by_protocol']
by_protocol = sorted(by_protocol, key=lambda x: x['annual_fees'], reverse=True)[:10]

sens_table = [["Protocol", "P/F @0.5x", "P/F @1.0x", "P/F @1.5x"]]
for r in by_protocol:
    pf_1 = r['pf']
    pf_05 = pf_1 * 2.0
    pf_15 = pf_1 * (2.0/3.0)
    sens_table.append([
        r['name'],
        f"{pf_05:.1f}x",
        f"{pf_1:.1f}x",
        f"{pf_15:.1f}x",
    ])

story.append(add_table(sens_table, [2.4*inch, 1.2*inch, 1.2*inch, 1.2*inch], 8.5))

story.append(PageBreak())

# TradFi comparables
story.append(Paragraph("TradFi Comparables (Market Cap and Revenue)", styles['H1']))

trad_table = [["Company", "Market Cap", "Revenue", "Fiscal Year", "P/S"]]
for r in tradfi['comps']:
    trad_table.append([
        r['company'],
        f"${r['market_cap_b']:.2f}B",
        f"${r['revenue_b']:.2f}B",
        r['fiscal_year'],
        f"{r['ps']:.1f}x",
    ])

story.append(add_table(trad_table, [2.1*inch, 1.2*inch, 1.0*inch, 0.8*inch, 0.6*inch], 8.5))

story.append(PageBreak())

# TradFi P/S chart
story.append(Paragraph("TradFi P/S Multiples", styles['H1']))

bar_chart2 = Drawing(chart_width, chart_height)
bar2 = VerticalBarChart()
bar2.x = 40
bar2.y = 20
bar2.height = chart_height - 40
bar2.width = chart_width - 60
bar2.data = [[r['ps'] for r in tradfi['comps']]]
bar2.categoryAxis.categoryNames = [r['company'] for r in tradfi['comps']]
bar2.categoryAxis.labels.boxAnchor = 'ne'
bar2.categoryAxis.labels.angle = 30
bar2.valueAxis.valueMin = 0
bar2.valueAxis.valueMax = max(r['ps'] for r in tradfi['comps']) * 1.2
bar2.bars[0].fillColor = colors.black
bar_chart2.add(bar2)
bar_chart2.add(String(45, chart_height-15, "P/S multiples for TradFi comps", fontSize=9))

story.append(bar_chart2)

story.append(PageBreak())

# Cross-market interpretation
story.append(Paragraph("Cross-Market Interpretation", styles['H1']))

interp_points = [
    "Crypto protocols often lack durable, contractual claims on cashflows; governance can alter fee distribution or token economics.",
    "Regulatory uncertainty raises required returns for token cashflows relative to regulated TradFi entities.",
    "Fee generation is activity-sensitive and may be less durable across regimes than exchange or card network revenue.",
    "Token dilution and incentives can overwhelm fee capture, depressing valuation multiples.",
]
for pt in interp_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(PageBreak())

# Risks and caveats
story.append(Paragraph("Risks and Caveats", styles['H1']))

risk_points = [
    "Fee and revenue data depends on protocol accounting and can vary by source; DefiLlama definitions are used here.",
    "Market cap comparisons assume circulating supply; actual float or liquidity can differ materially.",
    "Category classification is heuristic and may misclassify edge protocols.",
    "Market cap time series uses Santiment coverage; not all protocols have matched slugs.",
]
for pt in risk_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(PageBreak())

# Appendix: Category mapping
story.append(Paragraph("Appendix A: Category Mapping (Top 25 Fees)", styles['H1']))

map_table = [["Protocol", "Category"]]
for item in crypto['category_mapping_top']:
    map_table.append([item['entity_id'], item['category']])

story.append(add_table(map_table, [3.2*inch, 2.5*inch], 8.5))

story.append(PageBreak())

# Appendix: Formula glossary
story.append(Paragraph("Appendix B: Formula Glossary", styles['H1']))

formulas = [
    "P/F = Market Cap / Annualized Fees",
    "P/Revenue = Market Cap / Annualized Revenue",
    "Annualized Fees = Window Fees * (365 / Window Days)",
    "HHI = sum(share^2) across protocols",
    "Gini = inequality measure of fee distribution",
]
for f in formulas:
    story.append(Paragraph(f"• {f}", styles['Body']))

story.append(PageBreak())

# Sources
story.append(Paragraph("Sources", styles['H1']))
source_lines = [
    "[S1] DefiLlama fees/revenue definitions",
    "[S2] CoinGecko market cap methodology",
    "[S3] CoinMarketCap market cap methodology",
    "[S4] Visa Onchain Analytics stablecoin benchmarks",
    "[S5] FOMC statement (Jan 28, 2026)",
    "[S6] FRED DGS10",
    "[S7] FRED DGS2",
    "[S8] FRED DEXUSUK",
    "[S9] CME FY2024 results",
    "[S10] ICE FY2024 results",
    "[S11] Nasdaq FY2024 results",
    "[S12] Cboe FY2024 results",
    "[S13] LSEG FY2024 results",
    "[S14] Schwab FY2024 results",
    "[S15] IBKR FY2024 results",
    "[S16] Coinbase FY2024 shareholder letter",
    "[S17] Visa FY2025 annual report",
    "[S18] Mastercard FY2024 results",
    "[S19] PayPal FY2024 revenue (StockAnalysis)",
    "[S20] Block FY2024 revenue (StockAnalysis)",
    "[S21] Electronic Arts FY2025 results",
    "[S22] Take-Two FY2025 results",
    "[S23] CompaniesMarketCap (market caps for most comps)",
    "[S24] StockAnalysis (market cap for LSEG)",
]

for line in source_lines:
    story.append(Paragraph(f"• {line}", styles['Small']))

# Build

doc = SimpleDocTemplate(
    OUTPUT_PATH,
    pagesize=LETTER,
    leftMargin=0.75 * inch,
    rightMargin=0.75 * inch,
    topMargin=0.75 * inch,
    bottomMargin=0.75 * inch,
)

doc.build(story, onFirstPage=on_page, onLaterPages=on_page)

print(OUTPUT_PATH)
