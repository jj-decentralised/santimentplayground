import { useMemo, useState } from "react";

type Props = {
  metrics: string[];
  value: string;
  onChange: (next: string) => void;
  listId?: string;
};

export default function MetricSelect({ metrics, value, onChange, listId = "metric-list" }: Props) {
  const [q, setQ] = useState(value);

  const matches = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return metrics.slice(0, 50);
    return metrics.filter((m) => m.toLowerCase().includes(needle)).slice(0, 50);
  }, [metrics, q]);

  const commit = (next: string) => {
    setQ(next);
    onChange(next);
  };

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Metric</div>
      <input
        className="input"
        list={listId}
        placeholder="Search metric (e.g. daily_active_addresses)"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onBlur={() => commit(q)}
      />
      <datalist id={listId}>
        {matches.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <div className="muted small">Tip: use metric meta (docsLink, availability) via “Provenance”.</div>
    </div>
  );
}
