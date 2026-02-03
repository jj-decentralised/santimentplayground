"use client";

import { useMemo } from "react";

type PricePoint = {
  date: string;
  price: number;
};

type EventPoint = {
  date: string;
  burned?: number;
};

type LineChartWithEventsProps = {
  title: string;
  series: PricePoint[];
  events: EventPoint[];
  height?: number;
};

const buildPath = (points: Array<[number, number]>) => {
  if (!points.length) return "";
  return points.map((point, idx) => `${idx === 0 ? "M" : "L"}${point[0]} ${point[1]}`).join(" ");
};

export default function LineChartWithEvents({ title, series, events, height = 240 }: LineChartWithEventsProps) {
  const { path, minValue, maxValue, eventMarkers } = useMemo(() => {
    if (!series.length) {
      return { path: "", minValue: 0, maxValue: 0, eventMarkers: [] as Array<{ x: number; y: number }> };
    }
    const values = series.map((point) => point.price);
    const minValue = Math.min(...values);
    const maxValue = Math.max(...values);
    const range = maxValue - minValue || 1;
    const points: Array<[number, number]> = series.map((point, index) => {
      const x = (index / Math.max(series.length - 1, 1)) * 100;
      const y = 100 - ((point.price - minValue) / range) * 100;
      return [x, y];
    });

    const eventMarkers = events
      .map((event) => {
        const idx = series.findIndex((point) => point.date === event.date);
        if (idx < 0) return null;
        const x = (idx / Math.max(series.length - 1, 1)) * 100;
        const y = points[idx]?.[1] ?? 100;
        return { x, y };
      })
      .filter((item): item is { x: number; y: number } => item !== null);

    return { path: buildPath(points), minValue, maxValue, eventMarkers };
  }, [series, events]);

  return (
    <div className="token-chart">
      <div className="chart-card__header">
        <div>
          <div className="chart-card__title">{title}</div>
          <div className="chart-card__subtitle">Burn events are marked on the curve.</div>
        </div>
        <div className="chart-card__range">
          {minValue.toLocaleString()} -> {maxValue.toLocaleString()}
        </div>
      </div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ height, width: "100%" }}>
        <defs>
          <linearGradient id="grid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(0,0,0,0.08)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0.02)" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="100" height="100" fill="url(#grid)" opacity="0.35" />
        <line x1="0" y1="100" x2="100" y2="100" stroke="rgba(0,0,0,0.2)" strokeWidth="0.4" />
        {path ? (
          <path d={path} fill="none" stroke="#2445d7" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        ) : null}
        {eventMarkers.map((marker, idx) => (
          <g key={idx}>
            <line x1={marker.x} y1="0" x2={marker.x} y2="100" stroke="#d35627" strokeWidth="0.6" />
            <circle cx={marker.x} cy={marker.y} r="1.6" fill="#d35627" />
          </g>
        ))}
      </svg>
    </div>
  );
}
