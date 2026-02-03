import clsx from "clsx";

type Props = {
  status: "loading" | "error" | "ready";
  asOf: string | null;
  onRefresh: () => void;
};

export default function Hero({ status, asOf, onRefresh }: Props) {
  return (
    <div className="hero">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h1 className="title">Crypto Revenue Map</h1>
          <p className="subtitle">
            Rolling annual revenue by source category, cashflow “capture” vs supply-side, tokenholder economics, and the valuation
            regime that prices it all.
          </p>
          <p className="muted small" style={{ margin: "10px 0 0" }}>
            {status === "ready" && asOf ? `As of ${new Date(asOf).toLocaleString()}` : status === "loading" ? "Loading…" : ""}
          </p>
        </div>
        <div className="row">
          <button className={clsx("button", "buttonPrimary")} onClick={onRefresh} title="Force refresh (bypass cache)">
            Refresh
          </button>
        </div>
      </div>
    </div>
  );
}

