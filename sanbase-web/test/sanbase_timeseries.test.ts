import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchTimeseries, graphqlRequest } from "../api/_lib/sanbase";

function makeResponse(opts: { status: number; json?: any; text?: string; headers?: Record<string, string> }): Response {
  const headers = new Headers(opts.headers ?? {});
  const status = opts.status;
  const ok = status >= 200 && status < 300;
  const bodyText = opts.text ?? (opts.json ? JSON.stringify(opts.json) : "");
  return {
    ok,
    status,
    statusText: ok ? "OK" : "ERR",
    headers,
    async json() {
      return opts.json;
    },
    async text() {
      return bodyText;
    },
  } as any as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sanbase timeseries", () => {
  it("normalizes object payload", async () => {
    process.env.SANTIMENT_API_KEY = "test";
    const payload = {
      data: {
        getMetric: {
          timeseriesDataPerSlugJson: {
            bitcoin: [{ datetime: "2024-01-01T00:00:00Z", value: 1 }],
          },
        },
      },
    };

    const fetchMock = vi.fn(async () => makeResponse({ status: 200, json: payload }));
    vi.stubGlobal("fetch", fetchMock);

    const series = await fetchTimeseries({
      metric: "daily_closing_price_usd",
      slugs: ["bitcoin"],
      from: "2024-01-01T00:00:00Z",
      to: "2024-01-02T00:00:00Z",
      interval: "1d",
      aggregation: "LAST",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(series.bitcoin?.length).toBe(1);
    expect(series.bitcoin?.[0]?.[1]).toBe(1);
  });

  it("normalizes list payload with {datetime, data:[{slug,value}]}", async () => {
    process.env.SANTIMENT_API_KEY = "test";
    const payload = {
      data: {
        getMetric: {
          timeseriesDataPerSlugJson: [
            { datetime: "2024-01-01T00:00:00Z", data: [{ slug: "bitcoin", value: "2" }] },
            { datetime: "2024-01-02T00:00:00Z", data: [{ slug: "bitcoin", value: 3 }] },
          ],
        },
      },
    };

    vi.stubGlobal("fetch", vi.fn(async () => makeResponse({ status: 200, json: payload })));
    const series = await fetchTimeseries({
      metric: "daily_closing_price_usd",
      slugs: ["bitcoin"],
      from: "2024-01-01T00:00:00Z",
      to: "2024-01-03T00:00:00Z",
      interval: "1d",
      aggregation: "LAST",
    });

    expect(series.bitcoin?.length).toBe(2);
    expect(series.bitcoin?.[0]?.[1]).toBe(2);
    expect(series.bitcoin?.[1]?.[1]).toBe(3);
  });

  it("falls back when aggregation argument is unsupported", async () => {
    process.env.SANTIMENT_API_KEY = "test";
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call++;
      if (call === 1) {
        return makeResponse({
          status: 200,
          json: { errors: [{ message: 'Unknown argument "aggregation" on field "timeseriesDataPerSlugJson".' }] },
        });
      }
      return makeResponse({
        status: 200,
        json: {
          data: {
            getMetric: {
              timeseriesDataPerSlugJson: { bitcoin: [["2024-01-01T00:00:00Z", 1]] },
            },
          },
        },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const series = await fetchTimeseries({
      metric: "daily_closing_price_usd",
      slugs: ["bitcoin"],
      from: "2024-01-01T00:00:00Z",
      to: "2024-01-02T00:00:00Z",
      interval: "1d",
      aggregation: "LAST",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(series.bitcoin?.length).toBe(1);
  });

  it("retries on 429 (retry-after=0)", async () => {
    process.env.SANTIMENT_API_KEY = "test";
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call++;
      if (call === 1) {
        return makeResponse({ status: 429, text: "rate limited", headers: { "retry-after": "0" } });
      }
      return makeResponse({ status: 200, json: { data: { getAvailableMetrics: ["a", "b"] } } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await graphqlRequest<{ getAvailableMetrics: string[] }>("{ getAvailableMetrics }");
    expect(res.getAvailableMetrics).toEqual(["a", "b"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("splits time range on complexity errors", async () => {
    process.env.SANTIMENT_API_KEY = "test";
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call++;
      if (call === 1) {
        return makeResponse({ status: 200, json: { errors: [{ message: "Operation is too complex" }] } });
      }
      if (call === 2) {
        return makeResponse({
          status: 200,
          json: {
            data: { getMetric: { timeseriesDataPerSlugJson: { bitcoin: [{ datetime: "2024-01-01T00:00:00Z", value: 1 }] } } },
          },
        });
      }
      return makeResponse({
        status: 200,
        json: {
          data: { getMetric: { timeseriesDataPerSlugJson: { bitcoin: [{ datetime: "2024-01-02T00:00:00Z", value: 2 }] } } },
        },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const series = await fetchTimeseries({
      metric: "daily_closing_price_usd",
      slugs: ["bitcoin"],
      from: "utc_now-10d",
      to: "utc_now",
      interval: "1d",
      aggregation: "LAST",
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(series.bitcoin?.length).toBe(2);
  });
});
