import { useMemo } from "react";
import type { SankeyGraph } from "../lib/types";
import { categoryColor } from "../lib/categories";
import { hexToRgba } from "../lib/color";
import { formatUsd } from "../lib/format";
import EChart from "./EChart";

const SINK_COLORS: Record<string, string> = {
  Tokenholders: "#6D28D9",
  Treasury: "#C2410C",
  "Supply-side + Others": "#334155",
};

export default function SankeyByCategory({ graph, activeCategories }: { graph: SankeyGraph; activeCategories: Set<string> }) {
  const option = useMemo(() => {
    const allowed = new Set(activeCategories);
    allowed.add("Tokenholders");
    allowed.add("Treasury");
    allowed.add("Supply-side + Others");

    const links = graph.links
      .filter((l) => allowed.has(l.source) && allowed.has(l.target))
      .map((l) => ({ source: l.source, target: l.target, value: l.value }));

    const outgoing = new Map<string, number>();
    const incoming = new Map<string, number>();
    for (const l of links) {
      outgoing.set(l.source, (outgoing.get(l.source) ?? 0) + l.value);
      incoming.set(l.target, (incoming.get(l.target) ?? 0) + l.value);
    }

    const nodes = graph.nodes
      .filter((n) => allowed.has(n.id))
      .map((n) => {
        const hex = SINK_COLORS[n.id] ?? categoryColor(n.id);
        const value = Math.max(outgoing.get(n.id) ?? 0, incoming.get(n.id) ?? 0);
        return {
          name: n.id,
          value,
          itemStyle: {
            color: hexToRgba(hex, 0.14),
            borderColor: hexToRgba(hex, 0.55),
            borderWidth: 1.1,
          },
        };
      });

    return {
      tooltip: {
        trigger: "item",
        backgroundColor: "#fff",
        borderColor: "#E7E9F0",
        borderWidth: 1,
        extraCssText: "border-radius:14px;box-shadow:0 24px 80px rgba(9,12,20,0.18);",
        textStyle: { color: "#0B0F1A", fontFamily: "Inter" },
        formatter: (p: any) => {
          if (p.dataType === "edge") {
            return `<div style="font-weight:800">${p.data.source} → ${p.data.target}</div><div><b>${formatUsd(
              p.data.value,
            )}</b></div>`;
          }
          const value = typeof p.value === "number" ? p.value : 0;
          return `<div style="font-weight:800">${p.name}</div>${value > 0 ? `<div><b>${formatUsd(value)}</b></div>` : ""}`;
        },
      },
      series: [
        {
          type: "sankey",
          data: nodes,
          links,
          emphasis: { focus: "adjacency" },
          nodeWidth: 10,
          nodeGap: 12,
          draggable: false,
          label: {
            color: "#0B0F1A",
            fontFamily: "Inter",
            fontWeight: 850,
            fontSize: 11,
            formatter: (p: any) => {
              const value = typeof p.value === "number" ? p.value : 0;
              return value > 0 ? `${p.name}\n${formatUsd(value)}` : String(p.name ?? "");
            },
          },
          lineStyle: { color: "source", opacity: 0.28, curveness: 0.55 },
        },
      ],
    };
  }, [graph, activeCategories]);

  return (
    <div className="card cardPad" style={{ height: 360 }}>
      <div className="kpiLabel" style={{ marginBottom: 10 }}>
        By Category
      </div>
      <EChart option={option} height={310} />
    </div>
  );
}
