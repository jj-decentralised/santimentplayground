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
import json
import os
import math

OUTPUT_PATH = "output/pdf/crypto_gs_style_report_v3.pdf"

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


def corr(x, y) -> float:
    if len(x) != len(y) or len(x) < 2:
        return 0.0
    mx = sum(x) / len(x)
    my = sum(y) / len(y)
    num = sum((a - mx) * (b - my) for a, b in zip(x, y))
    denx = math.sqrt(sum((a - mx) ** 2 for a in x))
    deny = math.sqrt(sum((b - my) ** 2 for b in y))
    return num / (denx * deny) if denx > 0 and deny > 0 else 0.0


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
# Derived metrics
# ------------------------------

window_30 = crypto['windows']['30d']
window_365 = crypto['windows']['365d']

fees_30 = window_30['totals']['fees']
rev_30 = window_30['totals']['revenue']
fees_365 = window_365['totals']['fees']
rev_365 = window_365['totals']['revenue']

rev_take_30 = rev_30 / fees_30 if fees_30 > 0 else 0.0
rev_take_365 = rev_365 / fees_365 if fees_365 > 0 else 0.0

stable_fees_30 = window_30['category_totals']['fees'].get('Stablecoin/RWA', 0.0)
stable_rev_30 = window_30['category_totals']['revenue'].get('Stablecoin/RWA', 0.0)

stable_fees_365 = window_365['category_totals']['fees'].get('Stablecoin/RWA', 0.0)
stable_rev_365 = window_365['category_totals']['revenue'].get('Stablecoin/RWA', 0.0)

# Correlation between monthly fees and market cap
monthly = crypto['monthly_series']
fees_series = [m['fees'] for m in monthly]
rev_series = [m['revenue'] for m in monthly]
mc_series = [m['market_cap'] for m in monthly]

corr_fees_mcap = corr(fees_series, mc_series)
corr_rev_mcap = corr(rev_series, mc_series)

# PF ratio range
pf_ratios = [m['pf_ratio'] for m in monthly if m['pf_ratio'] > 0]
pf_min = min(pf_ratios) if pf_ratios else 0.0
pf_max = max(pf_ratios) if pf_ratios else 0.0

# ------------------------------
# Build PDF
# ------------------------------

os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='TitleBig', fontName='Helvetica-Bold', fontSize=20, leading=24, spaceAfter=10))
styles.add(ParagraphStyle(name='H1', fontName='Helvetica-Bold', fontSize=13, leading=16, spaceAfter=6))
styles.add(ParagraphStyle(name='H2', fontName='Helvetica-Bold', fontSize=11, leading=14, spaceAfter=4))
styles.add(ParagraphStyle(name='Body', fontName='Helvetica', fontSize=10, leading=14, spaceAfter=6))
styles.add(ParagraphStyle(name='Small', fontName='Helvetica', fontSize=8.5, leading=12, spaceAfter=4))

story = []

# Cover
story.append(Paragraph("Crypto Revenue vs Valuation: Market Structure and Adoption", styles['TitleBig']))
story.append(Paragraph("Strategy memo tone. Public-source analysis only. Not investment advice.", styles['Body']))
story.append(Paragraph("Data coverage: Feb 2025 to Jan 2026 for on-chain fees/revenue (latest available in dataset).", styles['Small']))
story.append(Spacer(1, 0.2 * inch))

story.append(Paragraph("Executive Summary", styles['H1']))

summary_paragraph = (
    f"On-chain economic activity remains large in absolute terms: the last 30 days show {usd_fmt(fees_30)} of protocol fees and "
    f"{usd_fmt(rev_30)} of protocol revenue. Over the last 12 months, fees totaled {usd_fmt(fees_365)} and revenue "
    f"{usd_fmt(rev_365)}. Yet the valuation regime still discounts those cashflows relative to listed market infrastructure firms. "
    "The gap is explained less by fee scarcity and more by structural questions: who owns the cashflows, how durable they are, and "
    "whether tokenholder claims can survive governance and regulatory change."
)

story.append(Paragraph(summary_paragraph, styles['Body']))

summary_paragraph2 = (
    "Market structure has matured unevenly. Stablecoins and yield-bearing RWAs dominate the fee pool, while consumer apps, gaming, "
    "and most long-tail application categories still monetize weakly. The result is a bifurcated market: a small set of protocols "
    "with strong cash generation and a long tail with valuation narratives but limited cashflow."
)

story.append(Paragraph(summary_paragraph2, styles['Body']))

story.append(PageBreak())

# Market structure and adoption
story.append(Paragraph("Market Structure and Adoption", styles['H1']))

stablecoin = macro['stablecoin_benchmarks']

ms_paragraph = (
    "Stablecoin settlement has become the primary cashflow engine for crypto. Visa Onchain Analytics reports stablecoin supply "
    f"near {usd_fmt(stablecoin['circulating_supply_usd'])}, roughly {stablecoin['monthly_active_users'] / 1_000_000:.0f}M "
    f"monthly active users, and adjusted 30-day volume of {usd_fmt(stablecoin['adjusted_30d_volume_usd'])}. "
    "This supports the core market structure thesis: stablecoin rails can generate large fee pools without deep consumer app penetration."
)

story.append(Paragraph(ms_paragraph, styles['Body']))

ms_paragraph2 = (
    "The adoption profile is therefore asymmetric. A narrow set of power users and institutional flows account for the majority of "
    "value transfer, while mass consumer usage remains limited. This is a different dynamic than Web2 ad markets, where distribution "
    "and consumer surplus precede durable monetization."
)

story.append(Paragraph(ms_paragraph2, styles['Body']))

story.append(PageBreak())

# Macro context
story.append(Paragraph("Macro Discount-Rate Context", styles['H1']))

fomc = macro['fomc']
yields = macro['yields']

macro_paragraph = (
    f"Risk-free rates remain elevated. The FOMC target range (Jan 28, 2026) sits at {fomc['target_range']}. "
    f"The 10-year Treasury yield on {yields['dgs10']['date']} was {yields['dgs10']['value']:.2f}%, with the 2-year at "
    f"{yields['dgs2']['value']:.2f}%. Higher discount rates disproportionately compress valuations for cashflows with regulatory "
    "or governance uncertainty, which is particularly relevant for tokenholder economics."
)

story.append(Paragraph(macro_paragraph, styles['Body']))

story.append(PageBreak())

# Protocol cashflow map
story.append(Paragraph("Protocol Cashflow Map", styles['H1']))

cashflow_paragraph = (
    f"In the last 30 days, protocols generated {usd_fmt(fees_30)} in fees with {usd_fmt(rev_30)} accruing as revenue, a take rate "
    f"of {pct_fmt(rev_take_30)}. Over 12 months, the revenue take rate is {pct_fmt(rev_take_365)}. "
    "This difference between fees and revenue is critical: fees are paid by users, but revenue is the portion that accrues to protocol "
    "treasuries or tokenholders."
)

story.append(Paragraph(cashflow_paragraph, styles['Body']))

cashflow_paragraph2 = (
    f"Stablecoin and RWA-linked issuers account for {pct_fmt(stable_fees_30 / fees_30)} of fees and {pct_fmt(stable_rev_30 / rev_30)} "
    "of revenue in the 30-day window. In the 12-month window, the stablecoin share remains dominant at "
    f"{pct_fmt(stable_fees_365 / fees_365)} of fees and {pct_fmt(stable_rev_365 / rev_365)} of revenue."
)

story.append(Paragraph(cashflow_paragraph2, styles['Body']))

story.append(PageBreak())

# Monthly fees vs revenue chart
story.append(Paragraph("Fees vs Revenue Trend", styles['H1']))

months = [m['month'] for m in monthly]
fees_series_b = [m['fees']/1e9 for m in monthly]
rev_series_b = [m['revenue']/1e9 for m in monthly]

chart_width = 6.6 * inch
chart_height = 2.8 * inch

line_chart = Drawing(chart_width, chart_height)
plot = LinePlot()
plot.x = 40
plot.y = 20
plot.width = chart_width - 60
plot.height = chart_height - 40
plot.data = [list(zip(range(len(months)), fees_series_b)), list(zip(range(len(months)), rev_series_b))]
plot.lines[0].strokeColor = colors.black
plot.lines[0].symbol = makeMarker('Circle')
plot.lines[0].symbol.size = 3
plot.lines[1].strokeColor = colors.gray
plot.lines[1].symbol = makeMarker('Square')
plot.lines[1].symbol.size = 3
plot.xValueAxis.visible = False
plot.yValueAxis.valueMin = 0
plot.yValueAxis.valueMax = max(fees_series_b) * 1.15 if fees_series_b else 1
plot.yValueAxis.labelTextFormat = '%.0fB'
line_chart.add(plot)
line_chart.add(String(45, chart_height-15, "Fees (black) vs Revenue (gray), USD billions", fontSize=9))

story.append(line_chart)

story.append(Paragraph(
    "The fee and revenue series show a stable but cyclical pattern. This underscores a key valuation tension: short-term cash generation "
    "is real, but its durability across regimes remains the open question.",
    styles['Body']
))

story.append(PageBreak())

# Valuation divergence
story.append(Paragraph("Valuation Divergence", styles['H1']))

val_paragraph = (
    "Aggregate market cap versus fee generation shows a muted relationship. The correlation between monthly fees and aggregate market cap "
    f"is {corr_fees_mcap:.2f}, while the revenue-to-market cap correlation is {corr_rev_mcap:.2f}. The implied P/F ratio ranged from "
    f"{pf_min:.0f}x to {pf_max:.0f}x over the last year, emphasizing the sensitivity of valuation signals to both market caps and run-rate assumptions."
)

story.append(Paragraph(val_paragraph, styles['Body']))

# PF ratio chart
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

# Concentration
story.append(Paragraph("Concentration and Market Structure", styles['H1']))

conc_paragraph = (
    f"Concentration remains extreme. In the last 30 days, the top-10 protocols captured {pct_fmt(window_30['concentration']['fees']['top10_share'])} "
    f"of fees and {pct_fmt(window_30['concentration']['revenue']['top10_share'])} of revenue. The fee HHI is {window_30['concentration']['fees']['hhi']:.3f} "
    f"and the Gini coefficient is {window_30['concentration']['fees']['gini']:.3f}, indicating a highly skewed distribution."
)

story.append(Paragraph(conc_paragraph, styles['Body']))

conc_paragraph2 = (
    "This concentration implies that most market value is tied to a narrow set of protocols. It also means valuation multiples are highly "
    "sensitive to governance and competitive dynamics within that small set."
)

story.append(Paragraph(conc_paragraph2, styles['Body']))

story.append(PageBreak())

# Category mix
story.append(Paragraph("Sector Mix: Where Fees Come From", styles['H1']))

cat_30 = window_30['category_totals']

cats = sorted(cat_30['fees'].items(), key=lambda x: x[1], reverse=True)

cat_paragraph = (
    "Sector mix highlights the structural imbalance. Stablecoin and RWA-linked protocols dominate the fee pool, while DEXs, derivatives, "
    "and lending capture a smaller share. L1/L2 base layers contribute a meaningful but secondary portion, and other application categories "
    "remain comparatively small."
)

story.append(Paragraph(cat_paragraph, styles['Body']))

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

# Multiples overview
story.append(Paragraph("Multiples and Valuation Signals", styles['H1']))

pf_stats = crypto['multiples']['30d']['overall']['pf']
pr_stats = crypto['multiples']['30d']['overall']['pr']

mult_paragraph = (
    f"Across protocols with meaningful fee scale, 30-day run-rate P/F multiples show a median of {pf_stats['median']:.1f}x "
    f"(P25 {pf_stats['p25']:.1f}x, P75 {pf_stats['p75']:.1f}x). P/Revenue multiples show a median of {pr_stats['median']:.1f}x. "
    "These distributions indicate heavy discounting relative to traditional market infrastructure firms."
)

story.append(Paragraph(mult_paragraph, styles['Body']))

story.append(PageBreak())

# Sensitivity
story.append(Paragraph("Sensitivity: Run-Rate Assumptions", styles['H1']))

sens_paragraph = (
    "Because fees are volatile and cyclic, valuation multiples are highly sensitive to run-rate assumptions. The table below shows how P/F "
    "changes if actual sustainable fees are 0.5x or 1.5x the last-30-day run-rate."
)

story.append(Paragraph(sens_paragraph, styles['Body']))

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
story.append(Paragraph("TradFi Comparables", styles['H1']))

trad_paragraph = (
    "To benchmark valuations, we compare crypto cashflow multiples to listed exchanges, brokers, and payment networks. These companies "
    "generally trade at higher P/S multiples than most crypto protocols, reflecting contractual cashflows, regulatory clarity, and more stable "
    "business models."
)

story.append(Paragraph(trad_paragraph, styles['Body']))

trad_table = [["Company", "Market Cap", "Revenue", "Fiscal Year", "P/S"]]
for r in tradfi['comps']:
    trad_table.append([
        r['company'],
        f"${r['market_cap_b']:.2f}B",
        f"${r['revenue_b']:.2f}B",
        r['fiscal_year'],
        f"{r['ps']:.1f}x",
    ])

story.append(add_table(trad_table, [2.1*inch, 1.2*inch, 1.0*inch, 0.8*inch, 0.6*inch], 8.0))

story.append(PageBreak())

# Implications
story.append(Paragraph("Implications", styles['H1']))

imp_paragraph = (
    "The valuation discount is not a pure growth question. It is a rights-and-durability question. Protocols with clearer cashflow rights, "
    "reduced token dilution, and measurable user growth should see narrowing discounts first. Market structure also suggests that stablecoin and "
    "RWA cashflows will remain dominant unless consumer applications reach scale."
)

story.append(Paragraph(imp_paragraph, styles['Body']))

imp_paragraph2 = (
    "In the near term, the most actionable indicators are: persistence of fee generation outside stablecoins, stability of governance rules around "
    "cashflow capture, and regulatory clarity for revenue distribution."
)

story.append(Paragraph(imp_paragraph2, styles['Body']))

story.append(PageBreak())

# Risks and caveats
story.append(Paragraph("Risks and Caveats", styles['H1']))

risk_points = [
    "Fee and revenue data depends on protocol accounting; DefiLlama definitions are used here.",
    "Market cap comparisons assume circulating supply; actual float and liquidity differ across assets.",
    "Category classification is heuristic and may misclassify edge protocols.",
    "Market cap time series uses Santiment coverage; not all protocols are matched.",
]

for pt in risk_points:
    story.append(Paragraph(f"- {pt}", styles['Body']))

story.append(PageBreak())

# Appendix: Top protocols by fees and revenue
story.append(Paragraph("Appendix A: Top 25 Protocols by Fees and Revenue (30d)", styles['H1']))

fees_top = window_30['top_fees']
rev_top = window_30['top_revenue']

fees_table = [["Protocol", "Fees (30d)"]]
for ent, val in fees_top:
    fees_table.append([ent, usd_fmt(val)])

rev_table = [["Protocol", "Revenue (30d)"]]
for ent, val in rev_top:
    rev_table.append([ent, usd_fmt(val)])

story.append(add_table(fees_table, [3.4*inch, 1.8*inch], 8.5))
story.append(Spacer(1, 0.15 * inch))
story.append(add_table(rev_table, [3.4*inch, 1.8*inch], 8.5))

story.append(PageBreak())

# Appendix: Category mapping
story.append(Paragraph("Appendix B: Category Mapping (Top 25 Fees)", styles['H1']))

map_table = [["Protocol", "Category"]]
cat_lookup = {m['entity_id']: m['category'] for m in crypto['category_mapping_top']}
for ent, _ in fees_top:
    map_table.append([ent, cat_lookup.get(ent, "Other")])

story.append(add_table(map_table, [3.2*inch, 2.0*inch], 8.5))

story.append(PageBreak())

# Appendix: Sources
story.append(Paragraph("Appendix C: Sources", styles['H1']))

sources = [
    "DefiLlama fees and revenue definitions",
    "CoinGecko market cap methodology",
    "CoinMarketCap market cap methodology",
    "Visa Onchain Analytics stablecoin report",
    "FOMC statement Jan 28, 2026",
    "FRED DGS10, DGS2, DEXUSUK",
    "Company results: CME, ICE, Nasdaq, Cboe, LSEG, Schwab, IBKR, Coinbase, Visa, Mastercard, PayPal, Block, EA, Take-Two",
    "CompaniesMarketCap market cap snapshots",
    "StockAnalysis and TradingView where noted",
]

for s in sources:
    story.append(Paragraph(f"- {s}", styles['Small']))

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
