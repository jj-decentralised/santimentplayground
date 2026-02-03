import fs from "fs/promises";
import path from "path";

function isNumberLike(value) {
  if (typeof value !== "string") return false;
  const v = value.trim();
  if (!v) return false;
  if (v.toLowerCase() === "nan") return true;
  return /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v);
}

function coerce(value) {
  const v = String(value ?? "").trim();
  if (v === "") return null;
  if (v.toLowerCase() === "nan") return null;
  if (isNumberLike(v)) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return v;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  const pushField = () => {
    row.push(field);
    field = "";
  };

  const pushRow = () => {
    // skip completely empty rows
    if (row.length === 1 && row[0] === "") {
      row = [];
      return;
    }
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        const next = text[i + 1];
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      pushField();
      continue;
    }
    if (ch === "\n") {
      pushField();
      pushRow();
      continue;
    }
    if (ch === "\r") {
      continue;
    }
    field += ch;
  }
  pushField();
  pushRow();

  if (rows.length === 0) return { headers: [], records: [] };
  const headers = rows[0].map((h) => String(h ?? "").trim()).filter(Boolean);
  const records = [];
  for (const r of rows.slice(1)) {
    if (!r || r.length === 0) continue;
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = coerce(r[i] ?? "");
    }
    records.push(obj);
  }
  return { headers, records };
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

async function main() {
  const appRoot = path.resolve(process.cwd());
  const dataRoot = path.resolve(appRoot, "..", "data");
  const outRoot = path.resolve(appRoot, "public", "precomputed");
  await fs.mkdir(outRoot, { recursive: true });

  const generatedAt = new Date().toISOString();

  const sources = [
    { key: "assets", type: "csv", src: path.join(dataRoot, "assets.csv"), out: "assets.json" },
    { key: "econ_panel_regression", type: "csv", src: path.join(dataRoot, "econ_panel_regression.csv"), out: "econ_panel_regression.json" },
    { key: "econ_betas", type: "csv", src: path.join(dataRoot, "econ_betas.csv"), out: "econ_betas.json" },
    { key: "econ_granger", type: "csv", src: path.join(dataRoot, "econ_granger.csv"), out: "econ_granger.json" },
    { key: "econ_cointegration", type: "csv", src: path.join(dataRoot, "econ_cointegration.csv"), out: "econ_cointegration.json" },
    { key: "econ_pca", type: "csv", src: path.join(dataRoot, "econ_pca.csv"), out: "econ_pca.json" },
    { key: "econ_var", type: "csv", src: path.join(dataRoot, "econ_var.csv"), out: "econ_var.json" },
    { key: "catalog_metrics", type: "json", src: path.join(dataRoot, "catalog_metrics.json"), out: "catalog_metrics.json" }
  ];

  const manifest = { generatedAt, datasets: {} };

  for (const s of sources) {
    try {
      const outPath = path.join(outRoot, s.out);
      if (s.type === "csv") {
        const text = await fs.readFile(s.src, "utf8");
        const parsed = parseCsv(text);
        await fs.writeFile(outPath, JSON.stringify({ generatedAt, source: path.relative(appRoot, s.src), headers: parsed.headers, rows: parsed.records }, null, 2) + "\n");
        manifest.datasets[s.key] = {
          path: `/precomputed/${s.out}`,
          source: `../data/${path.basename(s.src)}`,
          rowCount: parsed.records.length,
          columns: parsed.headers
        };
      } else {
        const payload = await readJson(s.src);
        await fs.writeFile(outPath, JSON.stringify(payload, null, 2) + "\n");
        manifest.datasets[s.key] = {
          path: `/precomputed/${s.out}`,
          source: `../data/${path.basename(s.src)}`,
          rowCount: Array.isArray(payload?.availableMetrics) ? payload.availableMetrics.length : null
        };
      }
      // eslint-disable-next-line no-console
      console.log(`wrote ${path.relative(appRoot, outPath)}`);
    } catch (err) {
      manifest.datasets[s.key] = {
        path: `/precomputed/${s.out}`,
        source: `../data/${path.basename(s.src)}`,
        error: err instanceof Error ? err.message : String(err)
      };
      // eslint-disable-next-line no-console
      console.warn(`skip ${s.key}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const indexPath = path.join(outRoot, "index.json");
  await fs.writeFile(indexPath, JSON.stringify(manifest, null, 2) + "\n");
  // eslint-disable-next-line no-console
  console.log(`wrote ${path.relative(appRoot, indexPath)}`);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
