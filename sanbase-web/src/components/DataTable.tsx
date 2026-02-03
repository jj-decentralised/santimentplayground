import { useMemo, useState } from "react";

type Props = {
  title: string;
  rows: Array<Record<string, unknown>>;
  initialLimit?: number;
  searchableKeys?: string[];
};

function toStr(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  return String(v);
}

export default function DataTable({ title, rows, initialLimit = 200, searchableKeys }: Props) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(initialLimit);

  const columns = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows.slice(0, 50)) for (const k of Object.keys(r)) s.add(k);
    return [...s];
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    const keys = searchableKeys && searchableKeys.length > 0 ? searchableKeys : columns;
    return rows.filter((r) => keys.some((k) => toStr(r[k]).toLowerCase().includes(needle)));
  }, [rows, q, columns, searchableKeys]);

  const view = filtered.slice(0, limit);

  return (
    <div className="card cardPad">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
        <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>{title}</div>
        <div className="row">
          <input className="input" placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" value={limit} onChange={(e) => setLimit(Number(e.target.value))} style={{ minWidth: 130 }}>
            <option value={100}>100</option>
            <option value={200}>200</option>
            <option value={500}>500</option>
            <option value={1000}>1000</option>
          </select>
        </div>
      </div>
      <div className="muted small">
        Showing {view.length} / {filtered.length} rows
      </div>
      <div className="card" style={{ maxHeight: 420, overflow: "auto", marginTop: 12 }}>
        <table className="table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((r, idx) => (
              <tr key={idx}>
                {columns.map((c) => (
                  <td key={c}>{toStr(r[c])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

