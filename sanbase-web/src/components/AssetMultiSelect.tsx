import { useMemo, useState } from "react";
import clsx from "clsx";
import type { SanbaseProject } from "../lib/types";

type Props = {
  projects: SanbaseProject[];
  selected: string[];
  onChange: (next: string[]) => void;
  maxSelected?: number;
};

export default function AssetMultiSelect({ projects, selected, onChange, maxSelected = 25 }: Props) {
  const [q, setQ] = useState("");
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return projects;
    return projects.filter((p) => {
      const hay = `${p.slug} ${p.name} ${p.ticker ?? ""}`.toLowerCase();
      return hay.includes(needle);
    });
  }, [projects, q]);

  const toggle = (slug: string) => {
    onChange(
      (() => {
        const next = new Set(selectedSet);
        if (next.has(slug)) next.delete(slug);
        else {
          if (next.size >= maxSelected) return [...next];
          next.add(slug);
        }
        return [...next];
      })(),
    );
  };

  const clear = () => onChange([]);

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div style={{ fontFamily: "var(--font-sans)", fontWeight: 900 }}>Assets</div>
        <button className={clsx("button")} onClick={clear} disabled={selected.length === 0} title="Clear selection">
          Clear
        </button>
      </div>
      <input className="input" placeholder="Search (slug / name / ticker)" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="card" style={{ maxHeight: 420, overflow: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 34 }} />
              <th>Asset</th>
              <th className="num" style={{ width: 72 }}>
                Ticker
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => {
              const checked = selectedSet.has(p.slug);
              return (
                <tr key={p.slug} onClick={() => toggle(p.slug)} style={{ cursor: "pointer" }}>
                  <td>
                    <input type="checkbox" checked={checked} readOnly />
                  </td>
                  <td>
                    <div style={{ fontWeight: 800 }}>{p.name}</div>
                    <div className="muted small">{p.slug}</div>
                  </td>
                  <td className="num">{p.ticker ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="muted small">
        Selected: {selected.length}/{maxSelected}. (Server enforces max {maxSelected} slugs per request.)
      </div>
    </div>
  );
}

