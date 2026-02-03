"use client";

import { useMemo } from "react";

type DonutDatum = {
  label: string;
  value: number;
  color?: string;
};

type DonutChartProps = {
  title: string;
  data: DonutDatum[];
  size?: number;
};

const palette = ["#2445d7", "#7a808b", "#d35627", "#1f2c3d", "#1b6b57", "#3e7e4e", "#9c2f4f", "#5e3be1"];

const polarToCartesian = (center: number, radius: number, angle: number) => {
  const radians = ((angle - 90) * Math.PI) / 180.0;
  return {
    x: center + radius * Math.cos(radians),
    y: center + radius * Math.sin(radians)
  };
};

const describeArc = (center: number, radius: number, startAngle: number, endAngle: number) => {
  const start = polarToCartesian(center, radius, endAngle);
  const end = polarToCartesian(center, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`;
};

export default function DonutChart({ title, data, size = 220 }: DonutChartProps) {
  const { arcs, total } = useMemo(() => {
    const total = data.reduce((sum, item) => sum + item.value, 0) || 1;
    let currentAngle = 0;
    const arcs = data.map((item, index) => {
      const valueAngle = (item.value / total) * 360;
      const startAngle = currentAngle;
      const endAngle = currentAngle + valueAngle;
      currentAngle = endAngle;
      return {
        label: item.label,
        value: item.value,
        color: item.color ?? palette[index % palette.length],
        startAngle,
        endAngle
      };
    });
    return { arcs, total };
  }, [data]);

  const center = size / 2;
  const radius = size / 2 - 10;
  const innerRadius = radius * 0.62;

  return (
    <div className="section-card">
      <h3>{title}</h3>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <g>
          {arcs.map((arc) => (
            <path
              key={arc.label}
              d={describeArc(center, radius, arc.startAngle, arc.endAngle)}
              fill="none"
              stroke={arc.color}
              strokeWidth={radius - innerRadius}
              strokeLinecap="butt"
            />
          ))}
        </g>
        <circle cx={center} cy={center} r={innerRadius} fill="#fffdf7" />
        <text x={center} y={center - 4} textAnchor="middle" fontSize="16" fontFamily="var(--serif)">
          Share
        </text>
        <text x={center} y={center + 16} textAnchor="middle" fontSize="12" fill="#6c655d">
          Total
        </text>
      </svg>
      <div className="chart-card__legend">
        {arcs.map((arc) => (
          <div key={arc.label} className="legend-item">
            <span className="legend-swatch" style={{ backgroundColor: arc.color }} />
            {arc.label}
          </div>
        ))}
      </div>
    </div>
  );
}
