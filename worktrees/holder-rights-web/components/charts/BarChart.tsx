"use client";

import { useMemo } from "react";

type BarDatum = {
  label: string;
  value: number;
  color?: string;
};

type BarChartProps = {
  title: string;
  data: BarDatum[];
  height?: number;
};

const palette = ["#2445d7", "#7a808b", "#d35627", "#1f2c3d", "#1b6b57", "#3e7e4e", "#9c2f4f", "#5e3be1"];

export default function BarChart({ title, data, height = 220 }: BarChartProps) {
  const { maxValue, bars } = useMemo(() => {
    const maxValue = data.length ? Math.max(...data.map((item) => item.value)) : 1;
    const bars = data.map((item, index) => ({
      ...item,
      color: item.color ?? palette[index % palette.length]
    }));
    return { maxValue, bars };
  }, [data]);

  return (
    <div className="section-card">
      <h3>{title}</h3>
      <div style={{ height }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ height: "100%", width: "100%" }}>
          {bars.map((bar, index) => {
            const width = 100 / Math.max(bars.length, 1);
            const x = index * width + width * 0.1;
            const barWidth = width * 0.8;
            const barHeight = maxValue ? (bar.value / maxValue) * 85 : 0;
            const y = 95 - barHeight;
            return (
              <rect
                key={bar.label}
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                fill={bar.color}
                rx="1.2"
              />
            );
          })}
          <line x1="0" y1="95" x2="100" y2="95" stroke="rgba(0,0,0,0.15)" strokeWidth="0.4" />
        </svg>
      </div>
      <div className="chart-card__legend">
        {bars.map((bar) => (
          <div key={bar.label} className="legend-item">
            <span className="legend-swatch" style={{ backgroundColor: bar.color }} />
            {bar.label}
          </div>
        ))}
      </div>
    </div>
  );
}
