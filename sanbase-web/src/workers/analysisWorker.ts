import {
  correlationMatrix,
  crossCorrelationByLag,
  grangerCausality,
  pcaTopK,
  rollingCorrelation,
  simpleRegression,
  type GrangerResult,
  type PcaResult,
  type RegressionSummary,
} from "../lib/stats";

type CorrReq = {
  id: string;
  type: "corr_matrix";
  payload: { series: number[][]; method: "pearson" | "spearman" };
};

type RollingReq = {
  id: string;
  type: "rolling_corr";
  payload: { x: number[]; y: number[]; window: number; method: "pearson" | "spearman" };
};

type CrossReq = {
  id: string;
  type: "cross_corr";
  payload: { x: number[]; y: number[]; maxLag: number; method: "pearson" | "spearman" };
};

type RegReq = {
  id: string;
  type: "regression";
  payload: { x: number[]; y: number[]; hacLag?: number | null };
};

type GrangerReq = {
  id: string;
  type: "granger";
  payload: { x: number[]; y: number[]; maxLag: number };
};

type PcaReq = {
  id: string;
  type: "pca";
  payload: { matrix: number[][]; k?: number };
};

type WorkerRequest = CorrReq | RollingReq | CrossReq | RegReq | GrangerReq | PcaReq;

type WorkerResponse =
  | { id: string; ok: true; result: unknown }
  | { id: string; ok: false; error: string };

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  const respond = (res: WorkerResponse) => (self as any).postMessage(res);

  try {
    if (msg.type === "corr_matrix") {
      const result = correlationMatrix(msg.payload.series, msg.payload.method);
      respond({ id: msg.id, ok: true, result });
      return;
    }
    if (msg.type === "rolling_corr") {
      const result = rollingCorrelation(msg.payload.x, msg.payload.y, msg.payload.window, msg.payload.method);
      respond({ id: msg.id, ok: true, result });
      return;
    }
    if (msg.type === "cross_corr") {
      const result = crossCorrelationByLag(msg.payload.x, msg.payload.y, msg.payload.maxLag, msg.payload.method);
      respond({ id: msg.id, ok: true, result });
      return;
    }
    if (msg.type === "regression") {
      const result: RegressionSummary = simpleRegression(msg.payload.x, msg.payload.y, msg.payload.hacLag ?? null);
      respond({ id: msg.id, ok: true, result });
      return;
    }
    if (msg.type === "granger") {
      const result: GrangerResult[] = grangerCausality(msg.payload.y, msg.payload.x, msg.payload.maxLag);
      respond({ id: msg.id, ok: true, result });
      return;
    }
    if (msg.type === "pca") {
      const result: PcaResult = pcaTopK(msg.payload.matrix, msg.payload.k ?? 2);
      respond({ id: msg.id, ok: true, result });
      return;
    }
    respond({ id: msg.id, ok: false, error: "unknown_request_type" });
  } catch (err) {
    respond({ id: msg.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
