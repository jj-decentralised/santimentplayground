export function hexToRgba(hex: string, alpha: number): string {
  const raw = String(hex ?? "").trim().replace(/^#/, "");
  const full = raw.length === 3 ? raw.split("").map((c) => `${c}${c}`).join("") : raw;
  if (full.length !== 6) return `rgba(0, 0, 0, ${alpha})`;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return `rgba(0, 0, 0, ${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

