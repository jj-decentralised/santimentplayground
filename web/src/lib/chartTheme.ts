type AnyRecord = Record<string, any>;

const DEFAULT_FONT = '"EB Garamond", "Times New Roman", Times, serif';

const axisDefaults = {
  axisLine: { lineStyle: { color: "#E6E1D6" } },
  axisTick: { show: false },
  splitLine: { lineStyle: { color: "rgba(15, 23, 42, 0.06)" } },
  axisLabel: { color: "#5B6475", fontFamily: DEFAULT_FONT, fontWeight: 600 },
  nameTextStyle: { color: "#5B6475", fontFamily: DEFAULT_FONT, fontWeight: 700 },
};

const tooltipDefaults = {
  backgroundColor: "#fff",
  borderColor: "#E7E9F0",
  borderWidth: 1,
  extraCssText: "border-radius:14px;box-shadow:0 24px 80px rgba(9,12,20,0.18);",
  textStyle: { color: "#0B0F1A", fontFamily: DEFAULT_FONT },
};

export const chartTheme = {
  backgroundColor: "transparent",
  textStyle: { fontFamily: DEFAULT_FONT, color: "#0B0F1A" },
  legend: { textStyle: { color: "#5B6475", fontFamily: DEFAULT_FONT, fontWeight: 600 } },
};

function mergeDeep(target: AnyRecord, source: AnyRecord): AnyRecord {
  const out: AnyRecord = Array.isArray(target) ? [...target] : { ...target };
  if (!source || typeof source !== "object") return out;
  for (const [key, value] of Object.entries(source)) {
    if (Array.isArray(value)) {
      out[key] = value.slice();
    } else if (value && typeof value === "object") {
      out[key] = mergeDeep(out[key] ?? {}, value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function normalizeAxis(axis: any): any {
  if (!axis) return axis;
  if (Array.isArray(axis)) return axis.map((a) => normalizeAxis(a));
  return mergeDeep(axisDefaults, axis);
}

export function applyChartTheme(option: AnyRecord): AnyRecord {
  const base = mergeDeep(chartTheme, option ?? {});
  if (!base.tooltip) base.tooltip = tooltipDefaults;
  else base.tooltip = mergeDeep(tooltipDefaults, base.tooltip);
  if (base.xAxis) base.xAxis = normalizeAxis(base.xAxis);
  if (base.yAxis) base.yAxis = normalizeAxis(base.yAxis);

  const rewriteFonts = (node: any): any => {
    if (Array.isArray(node)) return node.map(rewriteFonts);
    if (!node || typeof node !== "object") return node;
    for (const [k, v] of Object.entries(node)) {
      if (k === "fontFamily") node[k] = DEFAULT_FONT;
      else node[k] = rewriteFonts(v);
    }
    return node;
  };

  return rewriteFonts(base);
}
