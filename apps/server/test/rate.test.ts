import request from "supertest";
import { describe, expect, test, vi } from "vitest";
import { createApp } from "../src/app";
import { createRateSource, parseEcbXml } from "../src/rate";

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope>
  <Cube>
    <Cube time='2026-11-27'>
      <Cube currency='USD' rate='1.0500'/>
      <Cube currency='NOK' rate='10.6850'/>
    </Cube>
  </Cube>
</gesmes:Envelope>`;

describe("parseEcbXml", () => {
  test("leest de NOK-koers en rekent om naar 1 NOK in euro", () => {
    const r = parseEcbXml(XML);
    expect(r.date).toBe("2026-11-27");
    expect(r.nokEur).toBeCloseTo(1 / 10.685, 10);
  });

  test("gooit als NOK of de datum ontbreekt", () => {
    expect(() => parseEcbXml("<Cube time='2026-11-27'></Cube>")).toThrow();
    expect(() => parseEcbXml("<Cube currency='NOK' rate='10.6'/>")).toThrow();
    expect(() => parseEcbXml("<Cube time='2026-11-27'><Cube currency='NOK' rate='0'/></Cube>")).toThrow();
  });
});

describe("createRateSource", () => {
  test("haalt bij de ECB op en bewaart 6 uur", async () => {
    let t = 0;
    const fetch = vi.fn(async () => new Response(XML));
    const source = createRateSource({ fetch, now: () => t });
    await source.get();
    t = 5 * 3_600_000;
    await source.get();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml");
    t = 7 * 3_600_000;
    await source.get();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test("bij een fout na eerder succes: geeft de vorige koers terug", async () => {
    let t = 0;
    const fetch = vi.fn().mockResolvedValueOnce(new Response(XML)).mockRejectedValueOnce(new Error("offline"));
    const source = createRateSource({ fetch, now: () => t });
    await source.get();
    t = 7 * 3_600_000;
    expect((await source.get()).date).toBe("2026-11-27");
  });

  test("http-fout zonder eerdere koers gooit", async () => {
    const source = createRateSource({ fetch: vi.fn(async () => new Response("nee", { status: 500 })), now: () => 0 });
    await expect(source.get()).rejects.toThrow();
  });
});

describe("GET /api/rate", () => {
  const base = { eb: null, storePath: "x", redirectUrl: "x" };

  test("geeft koers, datum en bron, ook zonder Enable Banking", async () => {
    const rate = { get: vi.fn(async () => ({ nokEur: 0.0936, date: "2026-11-27" })) };
    const res = await request(createApp({ ...base, rate })).get("/api/rate");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ nokEur: 0.0936, date: "2026-11-27", source: "ECB" });
  });

  test("fout bij ophalen geeft 502", async () => {
    const rate = { get: vi.fn(async () => Promise.reject(new Error("offline"))) };
    expect((await request(createApp({ ...base, rate })).get("/api/rate")).status).toBe(502);
  });
});
