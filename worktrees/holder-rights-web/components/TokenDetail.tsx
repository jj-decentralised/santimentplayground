"use client";

import LineChartWithEvents from "@/components/charts/LineChartWithEvents";
import { BurnEvent, PricePoint, ProtocolRow } from "@/lib/types";

const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 1,
  notation: "compact"
});

export default function TokenDetail({
  protocol,
  priceSeries,
  events
}: {
  protocol: ProtocolRow;
  priceSeries: PricePoint[];
  events: BurnEvent[];
}) {
  return (
    <div className="token-layout">
      <div className="top-nav">
        <div className="brand">Holder Rights</div>
        <div className="nav-links">
          <a href="/">Overview</a>
          <a href="/catalog">Catalog</a>
          <a href="/correlations">Correlations</a>
          <a href="/methodology">Methodology</a>
        </div>
      </div>

      <section className="hero">
        <div className="token-header">
          <div className="hero__kicker">{protocol.category ?? "Protocol"}</div>
          <h1>{protocol.name}</h1>
          <p>{protocol.rights_explanation ?? "No direct holder rights detected."}</p>
        </div>
        <div className="hero__meta">
          <div>
            Rights Category
            <strong>{protocol.rights_category ?? "N/A"}</strong>
          </div>
          <div>
            Market Cap
            <strong>{usdCompact.format(protocol.mcap ?? 0)}</strong>
          </div>
          <div>
            TVL (DBL)
            <strong>{usdCompact.format(protocol.tvl_avg_365d ?? 0)}</strong>
          </div>
          <div>
            Revenue (365d)
            <strong>{usdCompact.format(protocol.revenue_365d ?? 0)}</strong>
          </div>
        </div>
      </section>

      {priceSeries.length ? (
        <LineChartWithEvents title="Price With Burn Events" series={priceSeries} events={events} />
      ) : (
        <div className="notice">Price series not available for this token.</div>
      )}

      <div className="section-card">
        <h3>Burn Event Timeline</h3>
        {events.length ? (
          <ul className="token-events">
            {events.map((event, idx) => (
              <li key={`${event.date}-${idx}`}>
                {event.date}: burned {event.burned?.toLocaleString() ?? "N/A"}{" "}
                {event.label ? `- ${event.label}` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <div className="cell-sub">No burn events detected in DefiLlama emissions data.</div>
        )}
      </div>
    </div>
  );
}
