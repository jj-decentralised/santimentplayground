import clsx from "clsx";
import type { MetricMeta, TimeseriesRequest } from "../lib/types";
import { formatDateTime } from "../lib/format";

export type Provenance = {
  open: boolean;
  onClose: () => void;
  metric: string | null;
  meta: MetricMeta | null;
  request: TimeseriesRequest | null;
  responseAsOf: string | null;
};

function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: 10 }}>
      <div className="muted small" style={{ fontFamily: "var(--font-sans)", fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase" }}>
        {k}
      </div>
      <div style={{ fontFamily: "var(--font-sans)", fontSize: 13 }}>{v}</div>
    </div>
  );
}

export default function ProvenanceDrawer(props: Provenance) {
  if (!props.open) return null;
  return (
    <div className="overlay" role="dialog" aria-modal="true">
      <div className="overlayBackdrop" onClick={props.onClose} />
      <div className="drawer">
        <div className="drawerHeader">
          <div>
            <div className="drawerTitle">Data provenance</div>
            <div className="drawerMeta">
              <span>Sanbase (Santiment)</span>
              {props.responseAsOf ? <span>•</span> : null}
              {props.responseAsOf ? <span>As of {formatDateTime(props.responseAsOf)}</span> : null}
            </div>
          </div>
          <button className={clsx("button")} onClick={props.onClose}>
            Close
          </button>
        </div>

        <div className="drawerBody">
          <div className="card cardPad">
            <div style={{ fontWeight: 900, fontFamily: "var(--font-sans)" }}>Metric</div>
            <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <KV k="Metric" v={props.metric ?? "—"} />
              <KV
                k="Docs"
                v={
                  props.meta?.docsLink ? (
                    <a href={props.meta.docsLink} target="_blank" rel="noreferrer">
                      {props.meta.docsLink}
                    </a>
                  ) : (
                    "—"
                  )
                }
              />
              <KV k="Available since" v={props.meta?.availableSince ?? "—"} />
              <KV k="Last computed" v={props.meta?.lastDatetimeComputedAt ?? "—"} />
              <KV k="Min interval" v={props.meta?.minInterval ?? "—"} />
              <KV k="Default aggregation" v={props.meta?.defaultAggregation ?? "—"} />
              <KV
                k="Available aggregations"
                v={Array.isArray(props.meta?.availableAggregations) ? props.meta?.availableAggregations?.join(", ") : "—"}
              />
            </div>
          </div>

          <div className="card cardPad">
            <div style={{ fontWeight: 900, fontFamily: "var(--font-sans)" }}>Request</div>
            <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <KV k="From" v={props.request?.from ?? "—"} />
              <KV k="To" v={props.request?.to ?? "—"} />
              <KV k="Interval" v={props.request?.interval ?? "—"} />
              <KV k="Aggregation" v={props.request?.aggregation ?? "—"} />
              <KV k="Slugs" v={props.request ? `${props.request.slugs.length} selected` : "—"} />
            </div>
          </div>

          <div className="muted small">
            Note: client-side transforms (pct change, z-score, smoothing) are computed in-browser; the server proxies raw time series from
            Sanbase.
          </div>
        </div>
      </div>
    </div>
  );
}

