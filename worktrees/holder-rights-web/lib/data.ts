import { promises as fs } from "fs";
import path from "path";
import {
  BurnPayload,
  CorrelationRow,
  PricePayload,
  ProtocolRow,
  Summary
} from "@/lib/types";

const dataDir = path.join(process.cwd(), "public", "data");

async function readJson<T>(file: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(path.join(dataDir, file), "utf8");
    return JSON.parse(raw) as T;
  } catch (error) {
    return null;
  }
}

export async function loadSummary(): Promise<Summary | null> {
  return readJson<Summary>("summary.json");
}

export async function loadCorrelations(): Promise<CorrelationRow[] | null> {
  return readJson<CorrelationRow[]>("correlations.json");
}

export async function loadProtocols(): Promise<ProtocolRow[]> {
  const payload = await readJson<{ protocols: ProtocolRow[] }>("protocols.json");
  return payload?.protocols ?? [];
}

export async function loadBurnEvents(slug: string): Promise<BurnPayload | null> {
  return readJson<BurnPayload>(path.join("burn_events", `${slug}.json`));
}

export async function loadPriceSeries(geckoId: string): Promise<PricePayload | null> {
  return readJson<PricePayload>(path.join("price_series", `${geckoId}.json`));
}
