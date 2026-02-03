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

OUTPUT_PATH = "output/pdf/crypto_gs_style_report.pdf"

# ------------------------------
# Load data
# ------------------------------

with open('tmp/crypto_metrics.json') as f:
    crypto = json.load(f)

with open('tmp/tradfi_comps.json') as f:
    tradfi = json.load(f)

# ------------------------------
# Helpers
# ------------------------------

def usd_fmt(x):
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


def pct_fmt(x):
    return f"{x*100:.1f}%"

# ------------------------------
# Build PDF
# ------------------------------

os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='TitleBig', fontName='Helvetica-Bold', fontSize=20, leading=24, spaceAfter=10))
styles.add(ParagraphStyle(name='H1', fontName='Helvetica-Bold', fontSize=13, leading=16, spaceAfter=6))
styles.add(ParagraphStyle(name='Body', fontName='Helvetica', fontSize=10.2, leading=14))
styles.add(ParagraphStyle(name='Small', fontName='Helvetica', fontSize=9, leading=12))

story=[]

# Cover
story.append(Paragraph("Crypto Revenue vs Valuation: A Cross-Market Analyst Note", styles['TitleBig']))
story.append(Paragraph("Prepared Feb 3, 2026. Analyst-style note for internal discussion (not investment advice).", styles['Body']))
story.append(Spacer(1, 0.2*inch))

# Executive summary
story.append(Paragraph("Executive Summary", styles['H1']))

fees_30 = crypto['fees_30_total']
rev_30 = crypto['rev_30_total']
fees_365 = crypto['fees_365_total']
rev_365 = crypto['rev_365_total']

exec_points = [
    f"On-chain fees and protocol revenue remain large: {usd_fmt(fees_30)} fees and {usd_fmt(rev_30)} revenue over the last 30 days; {usd_fmt(fees_365)} fees and {usd_fmt(rev_365)} revenue over the last 12 months (DefiLlama definitions; internal aggregation). [S1]",
    f"Cashflow is highly concentrated. Top 10 protocols captured {pct_fmt(crypto['fees_top10_share'])} of fees and {pct_fmt(crypto['rev_top10_share'])} of revenue in the last 30 days.",
    "Stablecoin/RWA-related issuers dominate the fee pool; in our 30-day window they represent roughly two-thirds of fees and over four-fifths of revenue (manual category mapping).",
    "Top fee-generating protocols trade at low price-to-fees (P/F) run-rate multiples (median ~5.1x for top 15 by fees), while the long tail trades at extreme multiples, implying market skepticism on cashflow durability and tokenholder claim stability.",
    "Traditional market infrastructure firms (exchanges, brokers, and game publishers) trade at materially higher price-to-sales multiples than many crypto protocols with comparable or higher fee intensity.",
]

for pt in exec_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(Spacer(1, 0.15*inch))

# Macro context
story.append(Paragraph("Macro Discount Rate Context", styles['H1']))
macro_points = [
    "The FOMC maintained the federal funds target range at 3.5% to 3.75% on Jan 28, 2026, anchoring discount rates above recent-cycle averages. [S5]",
    "The 10-year Treasury constant maturity rate was 4.17% on Jan 5, 2026 (FRED DGS10). [S6]",
    "Higher risk-free rates increase required returns for long-duration or uncertain cashflows, amplifying the valuation penalty on crypto cashflows with governance and regulatory uncertainty.",
]
for pt in macro_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(PageBreak())

# Data & methodology
story.append(Paragraph("Data and Methodology", styles['H1']))
method = [
    "Fees and revenue are defined per DefiLlama: fees are total user-paid fees; revenue is the subset retained by the protocol (treasury/team/tokenholders). [S1]",
    "Market cap methodology follows CoinGecko and CoinMarketCap guidance: circulating supply-based market capitalization. [S2][S3]",
    "Crypto P/F uses market cap divided by annualized 30-day fees (fees x 12). This is a run-rate proxy, not a forecast.",
    "Stablecoin usage benchmarks use Visa Onchain Analytics summary metrics (supply, monthly active users, and bot-adjusted volume). [S4]",
    "TradFi comparables use company reported net revenues and market caps from CompaniesMarketCap (most names) and StockAnalysis (Robinhood) as of Jan-Feb 2026. [S7-S20]",
]
for pt in method:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(Spacer(1, 0.15*inch))

# Table: crypto totals
story.append(Paragraph("Crypto Fee and Revenue Totals", styles['H1']))

totals_table_data = [
    ["Metric", "Last 30 Days", "Last 12 Months", "Annualized from 30d"],
    ["Fees", usd_fmt(fees_30), usd_fmt(fees_365), usd_fmt(fees_30*12)],
    ["Revenue", usd_fmt(rev_30), usd_fmt(rev_365), usd_fmt(rev_30*12)],
]

table = Table(totals_table_data, colWidths=[1.6*inch, 1.5*inch, 1.5*inch, 1.8*inch])
table.setStyle(TableStyle([
    ('FONT', (0,0), (-1,0), 'Helvetica-Bold', 9),
    ('FONT', (0,1), (-1,-1), 'Helvetica', 9),
    ('BACKGROUND', (0,0), (-1,0), colors.lightgrey),
    ('GRID', (0,0), (-1,-1), 0.3, colors.grey),
    ('ALIGN', (1,1), (-1,-1), 'RIGHT'),
]))

story.append(table)
story.append(Spacer(1, 0.2*inch))

# Chart: monthly fees & revenue
story.append(Paragraph("Monthly Fees vs Revenue (12 months)", styles['H1']))

monthly = crypto['monthly_series']
months = [m['month'] for m in monthly]
fees_series = [m['fees']/1e9 for m in monthly]
rev_series = [m['revenue']/1e9 for m in monthly]

chart_width = 6.5*inch
chart_height = 2.6*inch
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
plot.yValueAxis.valueMax = max(fees_series)*1.15 if fees_series else 1
plot.yValueAxis.labelTextFormat = '%.0fB'
line_chart.add(plot)
line_chart.add(String(45, chart_height-15, "Fees (black) vs Revenue (gray), USD billions", fontSize=9))

story.append(line_chart)
story.append(PageBreak())

# Category split
story.append(Paragraph("Revenue Concentration by Category (Last 30 Days)", styles['H1']))

cat_fees = crypto['category_fees']
cat_rev = crypto['category_revenue']

cats = sorted(cat_fees.items(), key=lambda x: x[1], reverse=True)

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
bar.valueAxis.valueMax = max(v for _, v in cats)/1e9*1.2 if cats else 1
bar.valueAxis.valueSteps = [0,1,2,3,4,5,6,7]
bar.bars[0].fillColor = colors.black
bar_chart.add(bar)
bar_chart.add(String(45, chart_height-15, "Fees by category, USD billions (30d)", fontSize=9))

story.append(bar_chart)

# Category table
cat_table_data = [["Category", "Fees (30d)", "Share of Fees", "Revenue (30d)", "Share of Revenue"]]
fees_total = sum(cat_fees.values())
rev_total = sum(cat_rev.values())
for cat, val in cats:
    rev_val = cat_rev.get(cat, 0.0)
    cat_table_data.append([
        cat,
        usd_fmt(val),
        pct_fmt(val/fees_total if fees_total else 0),
        usd_fmt(rev_val),
        pct_fmt(rev_val/rev_total if rev_total else 0),
    ])

cat_table = Table(cat_table_data, colWidths=[1.6*inch, 1.2*inch, 1.1*inch, 1.2*inch, 1.1*inch])
cat_table.setStyle(TableStyle([
    ('FONT', (0,0), (-1,0), 'Helvetica-Bold', 9),
    ('FONT', (0,1), (-1,-1), 'Helvetica', 9),
    ('BACKGROUND', (0,0), (-1,0), colors.lightgrey),
    ('GRID', (0,0), (-1,-1), 0.3, colors.grey),
    ('ALIGN', (1,1), (-1,-1), 'RIGHT'),
]))

story.append(Spacer(1, 0.15*inch))
story.append(cat_table)

story.append(PageBreak())

# P/F table
story.append(Paragraph("Crypto Price-to-Fees (Run-Rate) Multiples", styles['H1']))
story.append(Paragraph(
    "P/F = market cap divided by annualized 30-day fees. This is a run-rate proxy. The median P/F for top 15 fee protocols is ~"
    f"{crypto['median_pf_top15']:.2f}x. Aggregate P/F across the sample is ~{crypto['agg_pf']:.1f}x, inflated by very large market caps relative to fee pools.",
    styles['Body']))

pf_table_data = [["Protocol", "Category", "Market Cap", "Fees (30d)", "Annualized Fees", "P/F"]]
for r in crypto['pf_top15']:
    pf_table_data.append([
        r['protocol'],
        r['category'],
        usd_fmt(r['market_cap']),
        usd_fmt(r['fees_30']),
        usd_fmt(r['annual_fees']),
        f"{r['pf']:.2f}x",
    ])

pf_table = Table(pf_table_data, colWidths=[1.5*inch, 1.1*inch, 1.2*inch, 1.1*inch, 1.1*inch, 0.6*inch])
pf_table.setStyle(TableStyle([
    ('FONT', (0,0), (-1,0), 'Helvetica-Bold', 8.5),
    ('FONT', (0,1), (-1,-1), 'Helvetica', 8.5),
    ('BACKGROUND', (0,0), (-1,0), colors.lightgrey),
    ('GRID', (0,0), (-1,-1), 0.3, colors.grey),
    ('ALIGN', (2,1), (-1,-1), 'RIGHT'),
]))

story.append(Spacer(1, 0.1*inch))
story.append(pf_table)

story.append(PageBreak())

# TradFi comps
story.append(Paragraph("Traditional Finance and Gaming Comparables", styles['H1']))
story.append(Paragraph(
    "Selected brokers, exchanges, and game publishers. Market caps are CompaniesMarketCap (most) and StockAnalysis (Robinhood) as of Jan-Feb 2026. Revenues are latest reported fiscal-year totals.",
    styles['Body']))

trad_table_data = [["Company", "Market Cap", "Revenue", "Fiscal Year", "P/S"]]
for r in tradfi:
    trad_table_data.append([
        r['company'],
        f"${r['market_cap_b']:.2f}B",
        f"${r['revenue_b']:.2f}B",
        r['fiscal_year'],
        f"{r['ps']:.1f}x",
    ])

trad_table = Table(trad_table_data, colWidths=[2.0*inch, 1.2*inch, 1.0*inch, 0.8*inch, 0.6*inch])
trad_table.setStyle(TableStyle([
    ('FONT', (0,0), (-1,0), 'Helvetica-Bold', 9),
    ('FONT', (0,1), (-1,-1), 'Helvetica', 9),
    ('BACKGROUND', (0,0), (-1,0), colors.lightgrey),
    ('GRID', (0,0), (-1,-1), 0.3, colors.grey),
    ('ALIGN', (1,1), (-1,-1), 'RIGHT'),
]))

story.append(Spacer(1, 0.1*inch))
story.append(trad_table)

# Bar chart for P/S
bar_chart2 = Drawing(chart_width, chart_height)
bar2 = VerticalBarChart()
bar2.x = 40
bar2.y = 20
bar2.height = chart_height - 40
bar2.width = chart_width - 60
bar2.data = [[r['ps'] for r in tradfi]]
bar2.categoryAxis.categoryNames = [r['company'] for r in tradfi]
bar2.categoryAxis.labels.boxAnchor = 'ne'
bar2.categoryAxis.labels.angle = 30
bar2.valueAxis.valueMin = 0
bar2.valueAxis.valueMax = max(r['ps'] for r in tradfi)*1.2
bar2.bars[0].fillColor = colors.black
bar_chart2.add(bar2)
bar_chart2.add(String(45, chart_height-15, "P/S multiples for TradFi comps", fontSize=9))

story.append(Spacer(1, 0.15*inch))
story.append(bar_chart2)

story.append(PageBreak())

# Interpretation and risks
story.append(Paragraph("Interpretation: Why the Discount?", styles['H1']))
interp_points = [
    "Cash flow rights are often unclear or mutable: governance proposals can change fee flows, and tokenholder claims are not always contractual.",
    "Regulatory and enforcement uncertainty raises required returns and increases the probability of future structural changes.",
    "Protocol revenue is activity-driven; durability across market regimes is still being tested.",
    "Incentive emissions and token dilution can overwhelm fee generation, weakening value capture.",
    "User distribution is narrow in key revenue streams; high fees can come from a small base of sophisticated users.",
]
for pt in interp_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(Spacer(1, 0.15*inch))

story.append(Paragraph("What Would Close the Gap", styles['H1']))
close_points = [
    "Sustained multi-year revenue growth outside stablecoins (DEXs, derivatives, consumer apps) with visible user expansion.",
    "Stable, enforceable token economics (clear fee share or buyback rules that persist across governance cycles).",
    "Regulatory clarity that lowers legal risk for revenue distribution and custody.",
    "Lower dilution with transparent treasury management and capital return policies.",
    "Institutional-grade reporting of cohorts, retention, and revenue durability.",
]
for pt in close_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(Spacer(1, 0.15*inch))

story.append(Paragraph("Stablecoin Adoption Benchmarks", styles['H1']))
stable_points = [
    "Visa Onchain Analytics reports stablecoin circulating supply approaching $250B, 47M monthly active users, and 30-day adjusted volume of $817.5B. [S4]",
    "These metrics imply that stablecoin settlement can scale without broad consumer app penetration, reinforcing the distribution vs product-market fit debate.",
]
for pt in stable_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(PageBreak())

# Sources
story.append(Paragraph("Sources", styles['H1']))
source_lines = [
    "[S1] DefiLlama Data Definitions (fees and revenue).",
    "[S2] CoinGecko Methodology (circulating supply and market cap).",
    "[S3] CoinMarketCap Methodology (market cap and circulating supply).",
    "[S4] Visa - Making sense of stablecoins (supply, users, adjusted volume).",
    "[S5] Federal Reserve FOMC Statement (Jan 28, 2026).",
    "[S6] FRED DGS10 10-year Treasury yield (Jan 5, 2026 value).",
    "[S7] Robinhood FY2024 results (net revenues).",
    "[S8] CME Group FY2024 results (revenue).",
    "[S9] Intercontinental Exchange FY2024 results (net revenues).",
    "[S10] Nasdaq FY2024 results (net revenue).",
    "[S11] Charles Schwab FY2024 results (net revenues).",
    "[S12] Electronic Arts FY2025 results (net revenue).",
    "[S13] Take-Two FY2025 results (GAAP net revenue).",
    "[S14] StockAnalysis Robinhood market cap (Jan 30, 2026).",
    "[S15] CompaniesMarketCap CME market cap (Jan 2026).",
    "[S16] CompaniesMarketCap ICE market cap (Feb 2026).",
    "[S17] CompaniesMarketCap Nasdaq market cap (Feb 2026).",
    "[S18] CompaniesMarketCap Schwab market cap (Jan 2026).",
    "[S19] CompaniesMarketCap Electronic Arts market cap (Dec 2025).",
    "[S20] CompaniesMarketCap Take-Two market cap (Dec 2025).",
]

for line in source_lines:
    story.append(Paragraph(f"• {line}", styles['Small']))

# Build

doc = SimpleDocTemplate(
    OUTPUT_PATH,
    pagesize=LETTER,
    leftMargin=0.75*inch,
    rightMargin=0.75*inch,
    topMargin=0.75*inch,
    bottomMargin=0.75*inch
)

doc.build(story)

print(OUTPUT_PATH)
