/** Dagelijkse referentiekoersen van de Europese Centrale Bank (gratis, geen sleutel nodig). */
export const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const CACHE_MS = 6 * 3_600_000;

export interface Rate {
  /** Waarde van 1 NOK in euro. */
  nokEur: number;
  /** Datum van de ECB-koers, YYYY-MM-DD. */
  date: string;
}

export interface RateSource {
  get(): Promise<Rate>;
}

/** De ECB geeft "1 EUR = x NOK"; wij willen "1 NOK = y EUR". */
export function parseEcbXml(xml: string): Rate {
  const date = xml.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1];
  const perEur = Number(xml.match(/currency=['"]NOK['"]\s+rate=['"]([\d.]+)['"]/)?.[1]);
  if (!date || !Number.isFinite(perEur) || perEur <= 0) throw new Error("ECB-koers voor NOK niet gevonden");
  return { nokEur: 1 / perEur, date };
}

/** Haalt de koers op en bewaart hem 6 uur. Bij een fout wordt de laatst bekende koers gebruikt. */
export function createRateSource(opts: { fetch?: typeof fetch; now?: () => number } = {}): RateSource {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  let cached: { rate: Rate; at: number } | null = null;

  return {
    async get() {
      if (cached && now() - cached.at < CACHE_MS) return cached.rate;
      try {
        const res = await doFetch(ECB_URL);
        if (!res.ok) throw new Error(`ECB ${res.status}`);
        cached = { rate: parseEcbXml(await res.text()), at: now() };
        return cached.rate;
      } catch (e) {
        if (cached) return cached.rate;
        throw e;
      }
    },
  };
}
