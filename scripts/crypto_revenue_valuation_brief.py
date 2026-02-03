from reportlab.lib.pagesizes import LETTER
from reportlab.lib.units import inch
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.graphics.shapes import Drawing, String
from reportlab.graphics.charts.lineplots import LinePlot
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.widgets.markers import makeMarker
from datetime import datetime, timedelta
import csv
from collections import defaultdict
import os

OUTPUT_PATH = "output/pdf/crypto_revenue_valuation_brief.pdf"

# ------------------------------
# Helpers
# ------------------------------

def usd_fmt(x):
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
# Load local data (DefiLlama fees/revenue)
# ------------------------------

rows=[]
with open('data/pf_multiple/defillama_daily.csv', newline='') as f:
    reader=csv.DictReader(f)
    for r in reader:
        r['date']=datetime.strptime(r['date'],'%Y-%m-%d').date()
        r['value']=float(r['value'])
        rows.append(r)

if not rows:
    raise SystemExit('No DefiLlama daily data found')

max_date=max(r['date'] for r in rows)
last30_start=max_date - timedelta(days=29)
last365_start=max_date - timedelta(days=364)

fees_30=defaultdict(float)
rev_30=defaultdict(float)
fees_365=defaultdict(float)
rev_365=defaultdict(float)

for r in rows:
    if r['date']>=last30_start:
        if r['metric']=='fees':
            fees_30[r['entity_id']]+=r['value']
        elif r['metric']=='revenue':
            rev_30[r['entity_id']]+=r['value']
    if r['date']>=last365_start:
        if r['metric']=='fees':
            fees_365[r['entity_id']]+=r['value']
        elif r['metric']=='revenue':
            rev_365[r['entity_id']]+=r['value']

# Totals
fees_30_total = sum(fees_30.values())
rev_30_total = sum(rev_30.values())
fees_365_total = sum(fees_365.values())
rev_365_total = sum(rev_365.values())

# Monthly totals
monthly=defaultdict(lambda: {'fees':0.0,'revenue':0.0})
for r in rows:
    ym=r['date'].strftime('%Y-%m')
    monthly[ym][r['metric']]+=r['value']
months=sorted(monthly.keys())
monthly_series=[(m, monthly[m]['fees'], monthly[m]['revenue']) for m in months]

# Concentration (top 10 share)
fees_30_sorted=sorted(fees_30.items(), key=lambda x: x[1], reverse=True)
rev_30_sorted=sorted(rev_30.items(), key=lambda x: x[1], reverse=True)

fees_top10_share = sum(v for _, v in fees_30_sorted[:10]) / fees_30_total if fees_30_total else 0.0
rev_top10_share = sum(v for _, v in rev_30_sorted[:10]) / rev_30_total if rev_30_total else 0.0

# Category mapping (manual for top protocols)
category={
    'tether':'Stablecoin/RWA',
    'ethena-usde':'Stablecoin/RWA',
    'usd-ai':'Stablecoin/RWA',
    'circle-usyc':'Stablecoin/RWA',
    'blackrock-buidl':'Stablecoin/RWA',
    'tether-gold':'Stablecoin/RWA',
    'ondo-yield-assets':'Stablecoin/RWA',
    'sky-lending':'Stablecoin/RWA',

    'solana':'Base layer',
    'tron':'Base layer',
    'bitcoin':'Base layer',
    'arbitrum':'Base layer',
    'injective':'Base layer',
    'CosmosHub':'Base layer',

    'uniswap-v3':'DEX',
    'curve-dex':'DEX',
    'pancakeswap-amm':'DEX',
    'aerodrome-slipstream':'DEX',
    'jupiter-aggregator':'DEX',

    'lido':'Staking',
    'coinbase-wrapped-staked-eth':'Staking',
    'jupiter-staked-sol':'Staking',
    'binance-staked-sol':'Staking',
    'doublezero-staked-sol':'Staking',

    'morpho-v1':'Lending',
    'maple':'Lending',
    'justlend':'Lending',

    'pump.fun':'Other',
    'virtuals-protocol':'Other',
    'chainlink-requests':'Other',
}

cat_fees=defaultdict(float)
for entity, val in fees_30.items():
    cat=category.get(entity, 'Other')
    cat_fees[cat]+=val

cat_revenue=defaultdict(float)
for entity, val in rev_30.items():
    cat=category.get(entity, 'Other')
    cat_revenue[cat]+=val

cat_fees_sorted=sorted(cat_fees.items(), key=lambda x: x[1], reverse=True)
cat_rev_sorted=sorted(cat_revenue.items(), key=lambda x: x[1], reverse=True)

# Join market cap data
mapping={}
with open('data/pf_multiple/defillama_mapping.csv', newline='') as f:
    reader=csv.DictReader(f)
    for r in reader:
        mapping[r['defillama_id']]=r['coin_id']

mcap={}
name={}
with open('data/pf_multiple/coingecko_top200.csv', newline='') as f:
    reader=csv.DictReader(f)
    for r in reader:
        mcap[r['id']]=float(r['market_cap'])
        name[r['id']]=r['name']

pf_rows=[]
for entity, fees in fees_30.items():
    cg_id=mapping.get(entity)
    if not cg_id or cg_id not in mcap:
        continue
    annual_fees=fees*12
    pf=mcap[cg_id]/annual_fees if annual_fees>0 else None
    pf_rows.append({
        'protocol': name.get(cg_id, entity),
        'entity_id': entity,
        'category': category.get(entity, 'Other'),
        'market_cap': mcap[cg_id],
        'fees_30': fees,
        'annual_fees': annual_fees,
        'pf': pf,
    })

pf_rows.sort(key=lambda x: x['fees_30'], reverse=True)

# TradFi comps (market cap in USD B, revenue in USD B)
tradfi = [
    {'company':'Robinhood', 'market_cap_b':80.84, 'revenue_b':2.95, 'fiscal_year':'FY2024'},
    {'company':'CME Group', 'market_cap_b':104.53, 'revenue_b':6.10, 'fiscal_year':'FY2024'},
    {'company':'Intercontinental Exchange', 'market_cap_b':99.13, 'revenue_b':9.30, 'fiscal_year':'FY2024'},
    {'company':'Nasdaq', 'market_cap_b':55.54, 'revenue_b':5.20, 'fiscal_year':'FY2025'},
    {'company':'Electronic Arts', 'market_cap_b':50.93, 'revenue_b':7.463, 'fiscal_year':'FY2025'},
    {'company':'Take-Two Interactive', 'market_cap_b':40.98, 'revenue_b':5.6336, 'fiscal_year':'FY2025'},
]

for row in tradfi:
    row['ps'] = row['market_cap_b']/row['revenue_b'] if row['revenue_b'] else None

# ------------------------------
# Build PDF
# ------------------------------

os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='TitleBig', fontName='Helvetica-Bold', fontSize=20, leading=24, spaceAfter=12))
styles.add(ParagraphStyle(name='H1', fontName='Helvetica-Bold', fontSize=14, leading=18, spaceAfter=6))
styles.add(ParagraphStyle(name='Body', fontName='Helvetica', fontSize=10.5, leading=14))
styles.add(ParagraphStyle(name='Small', fontName='Helvetica', fontSize=9, leading=12))

story=[]

story.append(Paragraph("Crypto Revenue vs Valuation: A Data-Heavy Briefing", styles['TitleBig']))
story.append(Paragraph(f"Prepared for Feb 3, 2026 discussion. Data window for on-chain fees/revenue: {last365_start} to {max_date}.", styles['Body']))
story.append(Spacer(1, 0.2*inch))

# Executive summary
story.append(Paragraph("Executive Summary", styles['H1']))
summary_points = [
    f"On-chain fees and protocol revenue remain large in absolute terms: ${fees_30_total/1e9:.2f}B in the last 30 days and ${fees_365_total/1e9:.2f}B in the last 12 months (top protocols in the dataset).",
    f"Revenue is extremely concentrated: the top 10 protocols captured {pct_fmt(fees_top10_share)} of fees and {pct_fmt(rev_top10_share)} of revenue in the last 30 days.",
    f"A manual category split shows Stablecoin/RWA cash-flow sources at ~{pct_fmt(cat_fees_sorted[0][1]/fees_30_total)} of fees and ~{pct_fmt(cat_rev_sorted[0][1]/rev_30_total)} of revenue, dwarfing most long-tail app categories.",
    "In TradFi, brokerages, exchanges, and game publishers typically trade at high price-to-sales multiples (roughly 6x-27x among selected comps), while many high-fee crypto protocols trade at low price-to-fees run-rate multiples (often 1x-6x), implying a steep discount.",
    "Interpretation: high cash generation exists, but token cash-flow rights, governance uncertainty, regulatory overhang, and dilution risk compress valuation multiples relative to TradFi." 
]
for pt in summary_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(Spacer(1, 0.2*inch))

# Section: On-chain revenue
story.append(Paragraph("On-Chain Fees and Revenue (Last 12 Months)", styles['H1']))
story.append(Paragraph(
    "Monthly totals based on DefiLlama fees and revenue data. Fees represent total protocol fees; revenue represents the portion accruing to protocol treasuries or token holders (per DefiLlama definitions).", styles['Body']))

# Line chart for monthly fees/revenue
chart_width=6.5*inch
chart_height=2.6*inch

# Prepare data in billions
x_vals=list(range(len(months)))
fees_series=[v/1e9 for _, v, _ in [(m, monthly[m]['fees'], monthly[m]['revenue']) for m in months]]
rev_series=[v/1e9 for _, _, v in [(m, monthly[m]['fees'], monthly[m]['revenue']) for m in months]]

line_chart=Drawing(chart_width, chart_height)
plot=LinePlot()
plot.x=40
plot.y=20
plot.width=chart_width-60
plot.height=chart_height-40
plot.data=[list(zip(x_vals, fees_series)), list(zip(x_vals, rev_series))]
plot.lines[0].strokeColor=colors.black
plot.lines[0].symbol=makeMarker('Circle')
plot.lines[0].symbol.size=3
plot.lines[1].strokeColor=colors.gray
plot.lines[1].symbol=makeMarker('Square')
plot.lines[1].symbol.size=3
plot.xValueAxis.valueMin=0
plot.xValueAxis.valueMax=len(months)-1
plot.xValueAxis.visible=False
plot.yValueAxis.valueMin=0
plot.yValueAxis.valueMax=max(fees_series)*1.1
plot.yValueAxis.valueSteps=[i for i in range(0, int(max(fees_series)*1.1)+1, 1)]
plot.yValueAxis.labelTextFormat='%.0fB'
line_chart.add(plot)
line_chart.add(String(45, chart_height-15, "Fees (black) vs Revenue (gray), USD billions", fontSize=9))

story.append(line_chart)
story.append(Spacer(1, 0.15*inch))

story.append(Paragraph(
    f"Peak month in this window: {max(months)} in fees of {usd_fmt(max(v for _, v, _ in monthly_series))} and revenue of {usd_fmt(max(v for _, _, v in monthly_series))}. Recent month {months[-1]} remained at {usd_fmt(monthly_series[-1][1])} fees and {usd_fmt(monthly_series[-1][2])} revenue.",
    styles['Body']))
story.append(Spacer(1, 0.2*inch))

# Section: Concentration and category split
story.append(Paragraph("Revenue Concentration and Category Split (Last 30 Days)", styles['H1']))
story.append(Paragraph(
    "Category split below is a manual classification of top-fee protocols into Stablecoin/RWA, Base Layer, DEX, Staking, Lending, and Other. This captures the macro pattern: cash-like issuers dominate. (Appendix lists the protocol-to-category mapping.)", styles['Body']))

# Bar chart for category fees
bar_chart=Drawing(chart_width, chart_height)
bar=VerticalBarChart()
bar.x=40
bar.y=20
bar.height=chart_height-40
bar.width=chart_width-60
bar.data=[[val/1e9 for _, val in cat_fees_sorted]]
bar.categoryAxis.categoryNames=[cat for cat, _ in cat_fees_sorted]
bar.categoryAxis.labels.boxAnchor='ne'
bar.categoryAxis.labels.angle=30
bar.valueAxis.valueMin=0
bar.valueAxis.valueMax=max(val for _, val in cat_fees_sorted)/1e9*1.2
bar.valueAxis.valueSteps=[0,1,2,3,4,5,6,7]
bar.bars[0].fillColor=colors.black
bar_chart.add(bar)
bar_chart.add(String(45, chart_height-15, "Fees by category, USD billions (30d)", fontSize=9))

story.append(bar_chart)
story.append(Spacer(1, 0.15*inch))

# Category table
cat_table_data=[["Category", "Fees (30d)", "Share of Fees", "Revenue (30d)", "Share of Revenue"]]
# Build revenue dict
cat_rev_dict=dict(cat_rev_sorted)
for cat, val in cat_fees_sorted:
    rev_val = cat_rev_dict.get(cat, 0.0)
    cat_table_data.append([
        cat,
        usd_fmt(val),
        pct_fmt(val/fees_30_total if fees_30_total else 0),
        usd_fmt(rev_val),
        pct_fmt(rev_val/rev_30_total if rev_30_total else 0)
    ])

cat_table = Table(cat_table_data, colWidths=[1.6*inch, 1.1*inch, 1.1*inch, 1.1*inch, 1.1*inch])
cat_table.setStyle(TableStyle([
    ('FONT', (0,0), (-1,0), 'Helvetica-Bold', 9),
    ('FONT', (0,1), (-1,-1), 'Helvetica', 9),
    ('BACKGROUND', (0,0), (-1,0), colors.lightgrey),
    ('GRID', (0,0), (-1,-1), 0.3, colors.grey),
    ('ALIGN', (1,1), (-1,-1), 'RIGHT'),
]))

story.append(cat_table)
story.append(Spacer(1, 0.2*inch))

# Section: P/F multiples
story.append(Paragraph("Crypto Price-to-Fees (Run-Rate) Multiples", styles['H1']))
story.append(Paragraph(
    "Below are top fee-generating protocols with available market cap data. Price-to-Fees (P/F) is calculated using market cap divided by annualized 30-day fees (fees x 12). These are rough, but highlight the valuation discount relative to TradFi P/S multiples.", styles['Body']))

pf_table_data=[["Protocol", "Category", "Market Cap", "Fees (30d)", "Annualized Fees", "P/F"]]
for r in pf_rows[:15]:
    pf_table_data.append([
        r['protocol'],
        r['category'],
        usd_fmt(r['market_cap']),
        usd_fmt(r['fees_30']),
        usd_fmt(r['annual_fees']),
        f"{r['pf']:.2f}x"
    ])

pf_table=Table(pf_table_data, colWidths=[1.4*inch, 1.1*inch, 1.2*inch, 1.1*inch, 1.1*inch, 0.6*inch])
pf_table.setStyle(TableStyle([
    ('FONT', (0,0), (-1,0), 'Helvetica-Bold', 8.5),
    ('FONT', (0,1), (-1,-1), 'Helvetica', 8.5),
    ('BACKGROUND', (0,0), (-1,0), colors.lightgrey),
    ('GRID', (0,0), (-1,-1), 0.3, colors.grey),
    ('ALIGN', (2,1), (-1,-1), 'RIGHT'),
]))

story.append(pf_table)
story.append(Spacer(1, 0.2*inch))

# Section: TradFi comps
story.append(Paragraph("Traditional Finance Comparables (Price-to-Sales)", styles['H1']))
story.append(Paragraph(
    "Market caps are as of Feb 3, 2026; revenues are latest reported fiscal-year totals from company releases. P/S is market cap divided by revenue.", styles['Body']))

tradfi_table_data=[["Company", "Market Cap", "Revenue", "Fiscal Year", "P/S"]]
for r in tradfi:
    tradfi_table_data.append([
        r['company'],
        f"${r['market_cap_b']:.2f}B",
        f"${r['revenue_b']:.2f}B",
        r['fiscal_year'],
        f"{r['ps']:.1f}x"
    ])

tradfi_table=Table(tradfi_table_data, colWidths=[2.1*inch, 1.2*inch, 1.0*inch, 0.8*inch, 0.6*inch])
tradfi_table.setStyle(TableStyle([
    ('FONT', (0,0), (-1,0), 'Helvetica-Bold', 9),
    ('FONT', (0,1), (-1,-1), 'Helvetica', 9),
    ('BACKGROUND', (0,0), (-1,0), colors.lightgrey),
    ('GRID', (0,0), (-1,-1), 0.3, colors.grey),
    ('ALIGN', (1,1), (-1,-1), 'RIGHT'),
]))

story.append(tradfi_table)
story.append(Spacer(1, 0.2*inch))

# Interpretation section
story.append(Paragraph("Interpretation: Why the Discount?", styles['H1']))
interp_points=[
    "Cash flow rights are often unclear: many tokens do not guarantee claims on protocol cash flows (or their rules change), which reduces valuation certainty.",
    "Regulatory risk and enforcement uncertainty raise the discount rate for token cash flows.",
    "Protocol revenues can be cyclical and activity-driven; durability of fees is still being tested across market cycles.",
    "Token dilution and incentive emissions can offset high fee generation if net value capture is weak.",
    "User distribution remains narrow: a small base of high-frequency users produces most fees, limiting consumer surplus and long-tail app monetization."
]
for pt in interp_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(Spacer(1, 0.2*inch))

# What would close the gap
story.append(Paragraph("What Would Close the Gap (Data-Backed Signals to Watch)", styles['H1']))
closing_points=[
    "Sustained, multi-year fee growth outside stablecoins (DEXs, derivatives, consumer apps) with visible user expansion.",
    "Clear, stable token economics (consistent fee share, buyback/burn policy, or explicit cash flow rights).",
    "Regulatory clarity that lowers legal/operational risk for revenue distribution.",
    "Reduced dilution from emissions combined with transparent treasury policy.",
    "More TradFi-style reporting on cohort retention, unit economics, and revenue durability."
]
for pt in closing_points:
    story.append(Paragraph(f"• {pt}", styles['Body']))

story.append(PageBreak())

# Appendix: category mapping
story.append(Paragraph("Appendix: Manual Category Mapping (Top Protocols)", styles['H1']))
app_table_data=[["Protocol", "Category"]]
for entity, _ in fees_30_sorted[:30]:
    app_table_data.append([entity, category.get(entity, 'Other')])

app_table=Table(app_table_data, colWidths=[3.0*inch, 2.0*inch])
app_table.setStyle(TableStyle([
    ('FONT', (0,0), (-1,0), 'Helvetica-Bold', 9),
    ('FONT', (0,1), (-1,-1), 'Helvetica', 9),
    ('BACKGROUND', (0,0), (-1,0), colors.lightgrey),
    ('GRID', (0,0), (-1,-1), 0.3, colors.grey),
]))

story.append(app_table)
story.append(Spacer(1, 0.2*inch))

# Sources section (URLs for traceability)
story.append(Paragraph("Sources (Selected)", styles['H1']))
source_lines=[
    "DefiLlama fees and revenue data (protocol fees/revenue dashboards).",
    "CoinGecko market cap methodology and API metadata.",
    "Company investor relations press releases for revenues: Robinhood (FY2024), CME (FY2024), Intercontinental Exchange (FY2024), Nasdaq (FY2025), Electronic Arts (FY2025), Take-Two Interactive (FY2025).",
    "Market cap snapshots as of Feb 3, 2026 from CompaniesMarketCap (Robinhood, CME, ICE, Nasdaq, EA, Take-Two)."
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
