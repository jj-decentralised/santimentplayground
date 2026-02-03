type WorkerResponse =
  | { id: string; ok: true; result: unknown }
  | { id: string; ok: false; error: string };

type Pending = { resolve: (v: any) => void; reject: (e: any) => void };

let worker: Worker | null = null;
const pending = new Map<string, Pending>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("../workers/analysisWorker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
    const msg = ev.data;
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.ok) p.resolve(msg.result);
    else p.reject(new Error(msg.error));
  };
  worker.onerror = (err) => {
    // best-effort: reject all pending
    for (const p of pending.values()) p.reject(err);
    pending.clear();
  };
  return worker;
}

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return (crypto as any).randomUUID();
  return String(Math.random()).slice(2) + String(Date.now());
}

export async function workerCall<T>(type: string, payload: any): Promise<T> {
  const w = getWorker();
  const id = newId();
  const msg = { id, type, payload };
  const p = new Promise<T>((resolve, reject) => pending.set(id, { resolve, reject }));
  w.postMessage(msg);
  return await p;
}

export function terminateWorker() {
  if (!worker) return;
  worker.terminate();
  worker = null;
  pending.clear();
}

