import clsx from "clsx";
import { useMemo, useState } from "react";
import EChart from "../components/EChart";
import PageHeader from "../components/PageHeader";
import TopNav from "../components/TopNav";

type ChartPoint = readonly [timestampMs: number, price: number];

type Computed =
  | {
      status: "ok";
      bucketUsd: number;
      currentPriceUsd: number;
      currentBucketUsd: number;
      lastSameBucket: { timestampMs: number; priceUsd: number };
      daysSince: number;
      daysAbove: number;
      maxSince: { timestampMs: number; priceUsd: number; gainPctFromBucket: number };
    }
  | { status: "no_history_match"; bucketUsd: number; currentPriceUsd: number; currentBucketUsd: number; daysSince: null }
  | { status: "insufficient_history"; bucketUsd: number; currentPriceUsd: number; currentBucketUsd: number; daysSince: null };

type ApiResponse = {
  coinId: string;
  vsCurrency: string;
  asOfMs: number;
  currentPrice: number;
  bucket: number;
  computed: Computed;
  chart: ChartPoint[];
  sampling?: "daily_utc_last";
};

type State =
  | { status: "idle"; data: null; error: null }
  | { status: "loading"; data: null; error: null }
  | { status: "error"; data: null; error: string }
  | { status: "ready"; data: ApiResponse; error: null };

const COINS: Array<{ id: string; label: string }> = [
  { id: "bitcoin", label: "Bitcoin (BTC)" },
  { id: "ethereum", label: "Ethereum (ETH)" },
  { id: "solana", label: "Solana (SOL)" },
  { id: "tether", label: "Tether (USDT)" },
  { id: "dogecoin", label: "Dogecoin (DOGE)" },
];

const BUCKETS = [
  { value: 1, label: "$1" },
  { value: 10, label: "$10" },
  { value: 100, label: "$100" },
  { value: 1_000, label: "$1,000" },
  { value: 5_000, label: "$5,000" },
];

function formatUsdFull(value: number, maxFractionDigits = 2) {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

function formatPct(value: number) {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${(value * 100).toFixed(1)}%`;
}

export default function PriceMemoryPage() {
  const [coinId, setCoinId] = useState("bitcoin");
  const [bucket, setBucket] = useState<number>(100);
  const [state, setState] = useState<State>({ status: "idle", data: null, error: null });

  const refresh = async () => {
    try {
      setState({ status: "loading", data: null, error: null });
      const url = new URL("/api/price-memory", window.location.origin);
      url.searchParams.set("id", coinId);
      url.searchParams.set("vs", "usd");
      url.searchParams.set("bucket", String(bucket));

      const res = await fetch(url.toString(), { headers: { accept: "application/json" } });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`API error (${res.status}): ${text || res.statusText}`);
      }
      const json = (await res.json()) as ApiResponse;
      setState({ status: "ready", data: json, error: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setState({ status: "error", data: null, error: msg });
    }
  };

  const option = useMemo(() => {
    if (state.status !== "ready") return null;
    const chart = state.data.chart ?? [];
    const computed = state.data.computed;

    const seriesData = chart.map(([ts, price]) => [ts, price]);

    const markLineData =
      computed.status === "ok" || computed.status === "no_history_match" || computed.status === "insufficient_history"
        ? [{ yAxis: computed.currentBucketUsd }]
        : [];

    const markPointData =
      computed.status === "ok"
        ? [
            {
              name: "Last time",
              coord: [computed.lastSameBucket.timestampMs, computed.lastSameBucket.priceUsd],
              value: "Last",
            },
          ]
        : [];

    return {
      grid: { left: 40, right: 18, top: 18, bottom: 36 },
      tooltip: { trigger: "axis", axisPointer: { type: "line" } },
      xAxis: { type: "time" },
      yAxis: {
        type: "value",
        axisLabel: { formatter: (v: number) => formatUsdFull(v, v >= 100 ? 0 : 4) },
        scale: true,
      },
      series: [
        {
          type: "line",
          name: "Price",
          showSymbol: false,
          data: seriesData,
          lineStyle: { width: 2 },
          markLine: { symbol: ["none", "none"], label: { formatter: "Bucket" }, data: markLineData },
          markPoint: { symbolSize: 60, label: { formatter: "{b}" }, data: markPointData },
        },
      ],
    };
  }, [state]);

  const asOf = state.status === "ready" ? new Date(state.data.asOfMs).toISOString() : null;

  return (
    <div className="container">
      <TopNav />
      <PageHeader
        title="Price Memory"
        subtitle="Pulls CoinGecko pricing and answers: when was the last time this traded around today’s price (rounded to a bucket), and how long you spent above it."
        status={state.status === "idle" ? "ready" : state.status}
        asOf={asOf}
        onRefresh={refresh}
      />

      <div className={clsx("card", "cardPad")} style={{ marginTop: 18 }}>
        <div className="row" style={{ alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ flex: 1, minWidth: 280 }}>
            <div className="kpiLabel">Asset</div>
            <div className="row" style={{ marginTop: 8 }}>
              <select className="select" value={coinId} onChange={(e) => setCoinId(e.target.value)}>
                {COINS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <div style={{ flex: 1 }}>
                <div className="muted small" style={{ marginBottom: 6 }}>
                  CoinGecko id (advanced)
                </div>
                <input
                  className="input"
                  value={coinId}
                  onChange={(e) => setCoinId(e.target.value.trim().toLowerCase())}
                  placeholder="bitcoin"
                />
              </div>
            </div>
          </div>

          <div style={{ minWidth: 220 }}>
            <div className="kpiLabel">“Same price” bucket</div>
            <div className="row" style={{ marginTop: 8 }}>
              <select className="select" value={bucket} onChange={(e) => setBucket(Number(e.target.value))}>
                {BUCKETS.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
              <button className={clsx("button", "buttonPrimary")} onClick={refresh} disabled={state.status === "loading"}>
                {state.status === "loading" ? "Loading…" : "Check"}
              </button>
            </div>
            <div className="muted small" style={{ marginTop: 10 }}>
              Bucketed price = round(current / bucket) × bucket.
            </div>
          </div>
        </div>

        {state.status === "error" ? (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontWeight: 900 }}>Couldn’t load.</div>
            <div className="muted small" style={{ marginTop: 8 }}>
              {state.error}
            </div>
          </div>
        ) : null}
      </div>

      {state.status === "ready" ? (
        <div className="section">
          <div className="grid2">
            <div className="card cardPad">
              <div className="kpiLabel">Now</div>
              <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: "-0.02em", marginTop: 6 }}>
                {formatUsdFull(state.data.currentPrice, state.data.currentPrice >= 100 ? 0 : 6)}
              </div>
              <div className="muted small" style={{ marginTop: 10 }}>
                Rounded bucket:{" "}
                <span style={{ fontWeight: 900 }}>{formatUsdFull(state.data.computed.currentBucketUsd, 0)}</span>
              </div>

              <div style={{ height: 14 }} />

              {state.data.computed.status === "ok" ? (
                <>
                  <div className="kpiLabel">Last time at this bucket</div>
                  <div style={{ fontSize: 20, fontWeight: 900, marginTop: 6 }}>
                    {new Date(state.data.computed.lastSameBucket.timestampMs).toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </div>
                  <div className="muted small" style={{ marginTop: 6 }}>
                    {state.data.computed.daysSince.toLocaleString()} days ago (at{" "}
                    {formatUsdFull(state.data.computed.lastSameBucket.priceUsd, 0)}).
                  </div>

                  <div style={{ height: 14 }} />

                  <div className="kpiLabel">“Days of lost gains”</div>
                  <div style={{ fontSize: 20, fontWeight: 900, marginTop: 6 }}>
                    {state.data.computed.daysAbove.toLocaleString()} days
                  </div>
                  <div className="muted small" style={{ marginTop: 6 }}>
                    Days since then where the price was above today’s bucket.
                  </div>
                </>
              ) : state.data.computed.status === "no_history_match" ? (
                <>
                  <div className="kpiLabel" style={{ marginTop: 18 }}>
                    Last time at this bucket
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 900, marginTop: 6 }}>Never (in available history)</div>
                  <div className="muted small" style={{ marginTop: 6 }}>
                    This bucket looks like a new high, or CoinGecko doesn’t have older data.
                  </div>
                </>
              ) : (
                <>
                  <div className="kpiLabel" style={{ marginTop: 18 }}>
                    Last time at this bucket
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 900, marginTop: 6 }}>Not enough history</div>
                </>
              )}
            </div>

            <div className="card cardPad">
              <div className="kpiLabel">Since last time</div>
              {state.data.computed.status === "ok" ? (
                <>
                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 10 }}>
                    <div>
                      <div className="muted small">Peak price</div>
                      <div style={{ fontSize: 20, fontWeight: 900 }}>
                        {formatUsdFull(state.data.computed.maxSince.priceUsd, 0)}
                      </div>
                    </div>
                    <div>
                      <div className="muted small">Peak gain vs bucket</div>
                      <div style={{ fontSize: 20, fontWeight: 900 }}>
                        {formatPct(state.data.computed.maxSince.gainPctFromBucket)}
                      </div>
                    </div>
                    <div>
                      <div className="muted small">Peak date</div>
                      <div style={{ fontSize: 20, fontWeight: 900 }}>
                        {new Date(state.data.computed.maxSince.timestampMs).toLocaleDateString("en-US", {
                          year: "numeric",
                          month: "short",
                          day: "numeric",
                        })}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="muted small" style={{ marginTop: 10 }}>
                  No stats yet.
                </div>
              )}

              <div style={{ height: 14 }} />
              {option ? <EChart option={option} height={340} /> : <div className="muted small">Chart loads after a check.</div>}
              <div className="muted small" style={{ marginTop: 10 }}>
                Chart shows daily (UTC) last price for the last ~365 days.
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
