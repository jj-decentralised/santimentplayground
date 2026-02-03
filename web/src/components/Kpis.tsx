import type { CryptoMetricsPayload, WindowKey } from "../lib/types";
import { formatPct, formatUsd } from "../lib/format";

type Props = {
  windowKey: WindowKey;
  data: CryptoMetricsPayload;
};

export default function Kpis({ windowKey, data }: Props) {
  const totals = data.windows[windowKey].totals;

  return (
    <div className="kpis">
      <div className="card cardPad">
        <div className="kpiLabel">Total Revenue ({windowKey})</div>
        <div className="kpiValue">{formatUsd(totals.revenue)}</div>
        <div className="kpiSub">Protocol-captured revenue</div>
      </div>
      <div className="card cardPad">
        <div className="kpiLabel">Total Fees ({windowKey})</div>
        <div className="kpiValue">{formatUsd(totals.fees)}</div>
        <div className="kpiSub">User fees across protocols</div>
      </div>
      <div className="card cardPad">
        <div className="kpiLabel">Take-Rate ({windowKey})</div>
        <div className="kpiValue">{formatPct(totals.takeRate)}</div>
        <div className="kpiSub">Revenue / Fees</div>
      </div>
      <div className="card cardPad">
        <div className="kpiLabel">Tokenholder Share ({windowKey})</div>
        <div className="kpiValue">{formatPct(totals.holdersShare)}</div>
        <div className="kpiSub">{totals.protocolCount.toLocaleString()} protocols included</div>
      </div>
    </div>
  );
}

