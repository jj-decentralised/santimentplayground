import clsx from "clsx";
import { useMemo, useState } from "react";
import { hexToRgba } from "../lib/color";
import { formatNumber, formatPct, formatUsd } from "../lib/format";
import { useProtocolProfile } from "../lib/useProtocolProfile";
import EChart from "./EChart";
import PipelineTabs from "./PipelineTabs";

type Props = {
  slug: string;
  onClose: () => void;
};

const FLOW_COLORS: Record<string, string> = {
  "User Fees": "#0F172A",
  Fees: "#0F172A",
  "Protocol Revenue": "#1D4ED8",
  "Supply-side Revenue": "#15803D",
  "Supply-side + Others": "#334155",
  "Other / Unknown": "#6B7280",
  Tokenholders: "#6D28D9",
  Treasury: "#C2410C",
};

function sum(values: Array<{ value: number }>): number {
  return values.reduce((a, b) => a + (Number.isFinite(b.value) ? b.value : 0), 0);
}

export default function ProtocolProfileDrawer({ slug, onClose }: Props) {
  const [range, setRange] = useState<"1y" | "2y" | "all">("2y");
  const profile = useProtocolProfile(slug, range);

  const header = useMemo(() => {
    if (profile.status !== "ready") return null;
    const p = profile.data;
    return {
      name: p.name as string,
      category: p.category as string | null,
      chains: (p.chains as string[]) ?? [],
      url: p.url as string | null,
      twitter: p.twitter as string | null,
      marketCap: (p.marketCap as number | null) ?? null,
      marketCapSource: (p.marketCapSource as string | null) ?? null,
      methodologyURL: p.methodologyURL as string | null,
    };
  }, [profile]);

  const totals = useMemo(() => {
    if (profile.status !== "ready") return null;
    const p = profile.data;
    const fees1y = Number(p?.totals?.dailyFees?.["1y"] ?? 0);
    const userFees1y = Number(p?.totals?.dailyUserFees?.["1y"] ?? fees1y);
    const rev1y = Number(p?.totals?.dailyRevenue?.["1y"] ?? 0);
    const protocolRev1y = Number(p?.totals?.dailyProtocolRevenue?.["1y"] ?? rev1y);
    const holders1y = Number(p?.totals?.dailyHoldersRevenue?.["1y"] ?? 0);
    const supplySideMetric1y = Number(p?.totals?.dailySupplySideRevenue?.["1y"] ?? NaN);
    const supply1y = Math.max(fees1y - rev1y, 0);
    const treasury1y = Math.max(protocolRev1y - holders1y, 0);
    const supplySide1y = Number.isFinite(supplySideMetric1y) && supplySideMetric1y >= 0 ? supplySideMetric1y : supply1y;
    const otherUnknown1y = userFees1y > 0 ? Math.max(userFees1y - supplySide1y - protocolRev1y, 0) : 0;
    return {
      fees1y,
      userFees1y,
      rev1y,
      protocolRev1y,
      holders1y,
      supply1y,
      supplySide1y,
      otherUnknown1y,
      treasury1y,
      takeRate1y: fees1y > 0 ? rev1y / fees1y : 0,
      holdersShare1y: rev1y > 0 ? holders1y / rev1y : 0,
    };
  }, [profile]);

  const volumeHighlights = useMemo(() => {
    if (profile.status !== "ready") return [];
    const pipelines = profile.data?.pipelines ?? [];
    const find = (id: string) => pipelines.find((p) => p.id === id);
    const items = [
      { id: "dex_volume", label: "DEX Volume" },
      { id: "derivatives_volume", label: "Derivatives Volume" },
      { id: "options_volume", label: "Options Volume" },
    ]
      .map(({ id, label }) => {
        const p = find(id);
        const t30 = Number(p?.totals?.["30d"] ?? 0);
        const t1y = Number(p?.totals?.["1y"] ?? 0);
        if (!Number.isFinite(t30) && !Number.isFinite(t1y)) return null;
        if (t30 <= 0 && t1y <= 0) return null;
        return { label, t30, t1y };
      })
      .filter((x): x is { label: string; t30: number; t1y: number } => Boolean(x));
    return items;
  }, [profile]);

  const seriesOption = useMemo(() => {
    if (profile.status !== "ready") return null;
    const s = profile.data?.series;
    const fees = (s?.fees ?? []) as Array<{ date: string; value: number }>;
    const revenue = (s?.revenue ?? []) as Array<{ date: string; value: number }>;
    const holders = (s?.holdersRevenue ?? []) as Array<{ date: string; value: number }>;
    if (fees.length === 0 && revenue.length === 0 && holders.length === 0) return null;

    const dates = fees.map((p) => p.date);

    const byType = (s?.byType ?? {}) as Record<string, Array<{ date: string; value: number }>>;
    const mapSeries = (arr: Array<{ date: string; value: number }>) => {
      const m = new Map<string, number>();
      for (const p of arr) m.set(p.date, p.value);
      return m;
    };

    const extra: Array<{
      name: string;
      color: string;
      data: number[];
    }> = [];

    const maybeAdd = (key: string, name: string, color: string) => {
      const arr = byType[key];
      if (!arr || arr.length === 0) return;
      const m = mapSeries(arr);
      extra.push({ name, color, data: dates.map((d) => m.get(d) ?? 0) });
    };

    maybeAdd("dailyUserFees", "User Fees", "rgba(17, 24, 39, 0.65)");
    maybeAdd("dailyProtocolRevenue", "Protocol Revenue", "rgba(47, 91, 255, 0.65)");
    maybeAdd("dailySupplySideRevenue", "Supply-side Revenue", "rgba(34, 197, 94, 0.75)");
    maybeAdd("dailyBribesRevenue", "Bribes Revenue", "rgba(249, 115, 22, 0.75)");

    return {
      animation: false,
      grid: { left: 70, right: 18, top: 18, bottom: 40 },
      tooltip: {
        trigger: "axis",
        backgroundColor: "#fff",
        borderColor: "#E7E9F0",
        borderWidth: 1,
        extraCssText: "border-radius:14px;box-shadow:0 24px 80px rgba(9,12,20,0.18);",
        textStyle: { color: "#0B0F1A", fontFamily: "Inter" },
        formatter: (params: any) => {
          const date = params?.[0]?.axisValueLabel;
          const lines = (params ?? []).map((p: any) => `${p.marker} ${p.seriesName}: <b>${formatUsd(p.data)}</b>`);
          return `<div style="font-weight:900">${date}</div><div style="margin-top:6px">${lines.join("<br/>")}</div>`;
        },
      },
      legend: {
        top: 0,
        textStyle: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700 },
      },
      xAxis: {
        type: "category",
        data: dates,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "#E7E9F0" } },
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700 },
      },
      yAxis: {
        type: "value",
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, formatter: (v: number) => formatUsd(v) },
      },
      series: [
        {
          type: "line",
          name: "Revenue",
          data: revenue.map((p) => p.value),
          smooth: true,
          symbol: "none",
          lineStyle: { color: "#2F5BFF", width: 2 },
          areaStyle: { color: "rgba(47, 91, 255, 0.10)" },
        },
        {
          type: "line",
          name: "Fees",
          data: fees.map((p) => p.value),
          smooth: true,
          symbol: "none",
          lineStyle: { color: "rgba(17, 24, 39, 0.85)", width: 2 },
        },
        {
          type: "line",
          name: "Holders Revenue",
          data: holders.map((p) => p.value),
          smooth: true,
          symbol: "none",
          lineStyle: { color: "rgba(168, 85, 247, 0.9)", width: 2 },
        },
        ...extra.map((e) => ({
          type: "line",
          name: e.name,
          data: e.data,
          smooth: true,
          symbol: "none",
          lineStyle: { color: e.color, width: 2, opacity: 0.9 },
        })),
      ],
    };
  }, [profile]);

  const ratiosOption = useMemo(() => {
    if (profile.status !== "ready") return null;
    const s = profile.data?.series;
    const capture = (s?.captureRatio ?? []) as Array<{ date: string; value: number }>;
    const holdersShare = (s?.holdersShare ?? []) as Array<{ date: string; value: number }>;
    if (capture.length === 0 && holdersShare.length === 0) return null;
    const dates = capture.map((p) => p.date);
    return {
      animation: false,
      grid: { left: 70, right: 18, top: 18, bottom: 40 },
      tooltip: {
        trigger: "axis",
        backgroundColor: "#fff",
        borderColor: "#E7E9F0",
        borderWidth: 1,
        extraCssText: "border-radius:14px;box-shadow:0 24px 80px rgba(9,12,20,0.18);",
        textStyle: { color: "#0B0F1A", fontFamily: "Inter" },
        formatter: (params: any) => {
          const date = params?.[0]?.axisValueLabel;
          const lines = (params ?? []).map((p: any) => `${p.marker} ${p.seriesName}: <b>${formatPct(p.data)}</b>`);
          return `<div style="font-weight:900">${date}</div><div style="margin-top:6px">${lines.join("<br/>")}</div>`;
        },
      },
      legend: {
        top: 0,
        textStyle: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700 },
      },
      xAxis: {
        type: "category",
        data: dates,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "#E7E9F0" } },
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700 },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: 1,
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, formatter: (v: number) => formatPct(v) },
      },
      series: [
        {
          type: "line",
          name: "Capture (Revenue / Fees)",
          data: capture.map((p) => p.value),
          smooth: true,
          symbol: "none",
          lineStyle: { color: "#111827", width: 2 },
        },
        {
          type: "line",
          name: "Tokenholder Share",
          data: holdersShare.map((p) => p.value),
          smooth: true,
          symbol: "none",
          lineStyle: { color: "rgba(168, 85, 247, 0.9)", width: 2 },
        },
      ],
    };
  }, [profile]);

  const breakdownOption = useMemo(() => {
    if (profile.status !== "ready") return null;
    const breakdown = profile.data?.breakdown?.revenue as Record<string, Array<{ date: string; value: number }>> | undefined;
    if (!breakdown) return null;
    const keys = Object.keys(breakdown);
    if (keys.length === 0) return null;
    const dates = breakdown[keys[0]]?.map((p) => p.date) ?? [];
    const series = keys.map((k, idx) => ({
      type: "line",
      name: k,
      data: breakdown[k].map((p) => p.value),
      stack: "rev",
      areaStyle: { opacity: 0.18 },
      symbol: "none",
      lineStyle: { width: 1.5, opacity: 0.8 },
    }));

    return {
      animation: false,
      grid: { left: 70, right: 18, top: 18, bottom: 60 },
      legend: {
        top: 0,
        textStyle: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700 },
        type: "scroll",
      },
      tooltip: {
        trigger: "axis",
        backgroundColor: "#fff",
        borderColor: "#E7E9F0",
        borderWidth: 1,
        extraCssText: "border-radius:14px;box-shadow:0 24px 80px rgba(9,12,20,0.18);",
        textStyle: { color: "#0B0F1A", fontFamily: "Inter" },
        formatter: (params: any) => {
          const date = params?.[0]?.axisValueLabel;
          const items = (params ?? []).slice(0, 10).map((p: any) => `${p.marker} ${p.seriesName}: <b>${formatUsd(p.data)}</b>`);
          const total = (params ?? []).reduce((acc: number, p: any) => acc + (Number(p.data) || 0), 0);
          return `<div style="font-weight:900">${date}</div><div style="margin-top:6px">Total: <b>${formatUsd(
            total,
          )}</b></div><div style="margin-top:6px">${items.join("<br/>")}</div>`;
        },
      },
      xAxis: {
        type: "category",
        data: dates,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: "#E7E9F0" } },
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700 },
      },
      yAxis: {
        type: "value",
        axisLine: { show: false },
        splitLine: { lineStyle: { color: "#EEF0F5" } },
        axisLabel: { color: "#5B6475", fontFamily: "Inter", fontWeight: 700, formatter: (v: number) => formatUsd(v) },
      },
      series,
    };
  }, [profile]);

  const usesOption = useMemo(() => {
    if (profile.status !== "ready" || !totals) return null;
    const bribes1y = Number(profile.data?.totals?.dailyBribesRevenue?.["1y"] ?? 0);
    const protocolRev1y = totals.protocolRev1y;
    const supply1y = totals.supplySide1y;
    const other = Math.max(totals.userFees1y - (supply1y + protocolRev1y + bribes1y), 0);
    const data = [
      { name: "Tokenholders", value: totals.holders1y },
      { name: "Treasury", value: totals.treasury1y },
      { name: "Supply-side", value: supply1y },
      { name: "Bribes", value: bribes1y },
      { name: "Other/Unknown", value: other },
    ].filter((d) => d.value > 0);
    if (!data.length) return null;
    return {
      tooltip: {
        trigger: "item",
        formatter: (p: any) => `<div style="font-weight:900">${p.name}</div><div><b>${formatUsd(p.value)}</b></div>`,
      },
      legend: { bottom: 0, type: "scroll" },
      series: [
        {
          type: "pie",
          radius: ["52%", "74%"],
          avoidLabelOverlap: true,
          label: { show: false },
          data,
        },
      ],
    };
  }, [profile, totals]);

  const sankeyOption = useMemo(() => {
    if (!totals) return null;
    const hasUserFees = totals.userFees1y > 0 && totals.userFees1y !== totals.fees1y;
    const hasSupplySide = totals.supplySide1y > 0;
    const hasOther = totals.otherUnknown1y > 0 && hasUserFees;

    const nodeNames = [
      hasUserFees ? "User Fees" : "Fees",
      "Protocol Revenue",
      hasSupplySide ? "Supply-side Revenue" : "Supply-side + Others",
      hasOther ? "Other / Unknown" : null,
      "Tokenholders",
      "Treasury",
    ].filter((x): x is string => Boolean(x));

    const first = hasUserFees ? "User Fees" : "Fees";
    const links = ([
      { source: first, target: "Protocol Revenue", value: totals.protocolRev1y },
      { source: first, target: hasSupplySide ? "Supply-side Revenue" : "Supply-side + Others", value: totals.supplySide1y },
      hasOther ? { source: first, target: "Other / Unknown", value: totals.otherUnknown1y } : null,
      { source: "Protocol Revenue", target: "Tokenholders", value: totals.holders1y },
      { source: "Protocol Revenue", target: "Treasury", value: totals.treasury1y },
    ] as Array<{ source: string; target: string; value: number } | null>)
      .filter((l): l is { source: string; target: string; value: number } => Boolean(l))
      .filter((l) => l.value > 0);

    const outgoing = new Map<string, number>();
    const incoming = new Map<string, number>();
    for (const l of links) {
      outgoing.set(l.source, (outgoing.get(l.source) ?? 0) + l.value);
      incoming.set(l.target, (incoming.get(l.target) ?? 0) + l.value);
    }

    const nodes = nodeNames.map((name) => {
      const hex = FLOW_COLORS[name] ?? "#6B7280";
      const value = Math.max(outgoing.get(name) ?? 0, incoming.get(name) ?? 0);
      return {
        name,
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
          if (p.dataType === "edge")
            return `<div style="font-weight:800">${p.data.source} → ${p.data.target}</div><div><b>${formatUsd(p.data.value)}</b></div>`;
          const value = typeof p.value === "number" ? p.value : 0;
          return `<div style="font-weight:900">${p.name}</div>${value > 0 ? `<div><b>${formatUsd(value)}</b></div>` : ""}`;
        },
      },
      series: [
        {
          type: "sankey",
          data: nodes,
          links,
          emphasis: { focus: "adjacency" },
          nodeWidth: 12,
          nodeGap: 14,
          draggable: false,
          label: {
            color: "#0B0F1A",
            fontFamily: "Inter",
            fontWeight: 850,
            fontSize: 12,
            formatter: (p: any) => {
              const value = typeof p.value === "number" ? p.value : 0;
              return value > 0 ? `${p.name}\n${formatUsd(value)}` : String(p.name ?? "");
            },
          },
          lineStyle: { color: "source", opacity: 0.3, curveness: 0.55 },
        },
      ],
    };
  }, [totals]);

  return (
    <div className="overlay" role="dialog" aria-modal="true">
      <div className="overlayBackdrop" onClick={onClose} />
      <div className="drawer">
        <div className="drawerHeader">
          <div style={{ minWidth: 0 }}>
            <div className="drawerTitle">{header?.name ?? slug}</div>
            <div className="drawerMeta">
              <span>{header?.category ?? "—"}</span>
              {header?.marketCap ? (
                <>
                  <span>·</span>
                  <span>
                    Mkt cap: {formatUsd(header.marketCap)}{" "}
                    <span className="muted small">({header.marketCapSource ?? "unknown"})</span>
                  </span>
                </>
              ) : null}
            </div>
            {header?.chains?.length ? (
              <div className="muted small" style={{ marginTop: 6 }}>
                Chains: {header.chains.slice(0, 10).join(", ")}
                {header.chains.length > 10 ? ` +${header.chains.length - 10} more` : ""}
              </div>
            ) : null}
            <div className="row" style={{ marginTop: 10, gap: 8 }}>
              <div className="chipRow">
                {(["1y", "2y", "all"] as const).map((r) => (
                  <button key={r} className={clsx("chip", range === r && "chipActive")} onClick={() => setRange(r)}>
                    {r.toUpperCase()}
                  </button>
                ))}
              </div>
              {header?.url ? (
                <a className="button" href={header.url} target="_blank" rel="noreferrer">
                  Open
                </a>
              ) : null}
              {header?.methodologyURL ? (
                <a className="button" href={header.methodologyURL} target="_blank" rel="noreferrer">
                  Adapter
                </a>
              ) : null}
            </div>
          </div>
          <button className="button" onClick={onClose}>
            Close
          </button>
        </div>

        {profile.status === "loading" && <div className="muted">Loading protocol profile…</div>}
        {profile.status === "error" && (
          <div className="card cardPad">
            <div style={{ fontWeight: 900 }}>Failed to load profile</div>
            <div className="muted small" style={{ marginTop: 6 }}>
              {profile.error}
            </div>
          </div>
        )}

        {profile.status === "ready" && totals && (
          <div className="drawerBody">
            <div className="kpis" style={{ marginTop: 0 }}>
              <div className="card cardPad">
                <div className="kpiLabel">Revenue (1y)</div>
                <div className="kpiValue">{formatUsd(totals.rev1y)}</div>
                <div className="kpiSub">Capture: {formatPct(totals.takeRate1y)}</div>
              </div>
              <div className="card cardPad">
                <div className="kpiLabel">Fees (1y)</div>
                <div className="kpiValue">{formatUsd(totals.fees1y)}</div>
                <div className="kpiSub">
                  {totals.userFees1y !== totals.fees1y ? `User fees: ${formatUsd(totals.userFees1y)} · ` : ""}Not captured:{" "}
                  {formatUsd(totals.supply1y)}
                </div>
              </div>
              <div className="card cardPad">
                <div className="kpiLabel">Tokenholders (1y)</div>
                <div className="kpiValue">{formatUsd(totals.holders1y)}</div>
                <div className="kpiSub">Share: {formatPct(totals.holdersShare1y)}</div>
              </div>
              <div className="card cardPad">
                <div className="kpiLabel">Treasury (1y)</div>
                <div className="kpiValue">{formatUsd(totals.treasury1y)}</div>
                <div className="kpiSub">P/R: {header?.marketCap && totals.rev1y > 0 ? formatNumber(header.marketCap / totals.rev1y) : "—"}</div>
              </div>
              <div className="card cardPad">
                <div className="kpiLabel">Active Volume</div>
                {volumeHighlights.length ? (
                  <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                    {volumeHighlights.map((v) => (
                      <div key={v.label}>
                        <div style={{ fontWeight: 800 }}>{v.label}</div>
                        <div className="muted small">
                          {v.t30 > 0 ? `${formatUsd(v.t30)} (30d)` : "—"} · {v.t1y > 0 ? `${formatUsd(v.t1y)} (1y)` : "—"}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="muted small" style={{ marginTop: 10 }}>
                    No volume pipelines available.
                  </div>
                )}
              </div>
            </div>

            <div className="grid2">
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Flow (1y)
                </div>
                <EChart option={sankeyOption as any} height={310} />
              </div>
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Fees / Revenue / Tokenholders
                </div>
                {seriesOption ? <EChart option={seriesOption as any} height={310} /> : <div className="muted">No series.</div>}
              </div>
            </div>

            <div className="card cardPad" style={{ height: 320 }}>
              <div className="kpiLabel" style={{ marginBottom: 10 }}>
                Uses of Fees (1y)
              </div>
              {usesOption ? <EChart option={usesOption as any} height={260} /> : <div className="muted">No breakdown.</div>}
            </div>

            <div className="grid2">
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Capture + Tokenholder Share
                </div>
                {ratiosOption ? <EChart option={ratiosOption as any} height={310} /> : <div className="muted">No series.</div>}
              </div>
              <div className="card cardPad" style={{ height: 360 }}>
                <div className="kpiLabel" style={{ marginBottom: 10 }}>
                  Revenue Breakdown (best-effort)
                </div>
                {breakdownOption ? <EChart option={breakdownOption as any} height={310} /> : <div className="muted">No breakdown.</div>}
              </div>
            </div>

            {profile.data?.pipelines?.length ? <PipelineTabs pipelines={profile.data.pipelines} /> : null}

            <div className="card cardPad">
              <div style={{ fontWeight: 900, marginBottom: 6 }}>Notes</div>
              <div className="muted small">
                <div>Series length: {profile.data?.series?.fees?.length?.toLocaleString?.() ?? "—"} days</div>
                <div>
                  Total revenue in range: {formatUsd(sum(profile.data?.series?.revenue ?? []))} · total fees in range:{" "}
                  {formatUsd(sum(profile.data?.series?.fees ?? []))}
                </div>
                <div>Available dataTypes: {(profile.data?.availableDataTypes ?? []).slice(0, 8).join(", ")}</div>
              </div>
              {profile.data?.notes?.length ? (
                <ul className="muted small" style={{ margin: "10px 0 0", paddingLeft: 18 }}>
                  {profile.data.notes.map((n: string, i: number) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
