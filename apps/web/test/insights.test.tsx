import type { Item, Transaction } from "@budget/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import App from "../src/App";
import { I18nProvider } from "../src/i18n";
import { SNAPSHOT_KEY } from "../src/store";

const renderApp = () => render(<I18nProvider><App /></I18nProvider>);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const tx = (date: string, amount: number, counterparty: string): Transaction => ({ date, amount, currency: "EUR", counterparty, description: "", source: "bank" });

const TX = [
  tx("2026-09-20", 2749, "InnovaWare"),
  tx("2026-10-18", 2449, "InnovaWare"),
  tx("2026-11-19", 2772, "InnovaWare"),
  tx("2026-09-10", -100, "Jumbo"),
  tx("2026-10-10", -300, "Jumbo"),
  tx("2026-11-10", -200, "Jumbo"),
  tx("2026-11-12", -600, "TIJME LUCCA VERVOORT"),
];
const ITEMS: Item[] = [{ id: "a", type: "cost", name: "ASR", amount: 166, day: 15, freq: "m", cat: "Verzekering", currency: "EUR" }];
const snapshot = (p: { transactions?: Transaction[]; balance?: number; at?: string } = {}) =>
  localStorage.setItem(
    SNAPSHOT_KEY,
    JSON.stringify({ transactions: p.transactions ?? TX, balances: [{ bank: "NL:Rabobank", amount: p.balance ?? 1200, currency: "EUR" }], since: "2026-09-05", at: p.at ?? "2026-12-04T11:00:00Z" }),
  );

let sync: ReturnType<typeof vi.fn<() => Response>>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T12:00:00+01:00"));
  sync = vi.fn(() => json({ transactions: TX, balances: [{ bank: "NL:Rabobank", amount: 1200, currency: "EUR" }], since: "2026-09-05", errors: [] }));
  const routes: Record<string, () => Response> = {
    "GET /api/banks": () => json({ configured: true, banks: [{ key: "NL:Rabobank", name: "Rabobank", country: "NL", validUntil: "2027-05-27T12:00:00Z", accounts: 1 }] }),
    "GET /api/rate": () => json({ nokEur: 0.08, date: "2026-12-04", source: "ECB" }),
    "POST /api/sync": () => sync(),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const route = routes[`${init?.method ?? "GET"} ${url}`];
      if (!route) throw new TypeError("geen route: " + url);
      return route();
    }),
  );
  localStorage.setItem("maandbudget-v2", JSON.stringify(ITEMS));
});
afterEach(() => vi.useRealTimers());

const section = async (title: string) => (await screen.findByRole("heading", { name: title })).closest("section") as HTMLElement;

describe("dagbudget en waarschuwing", () => {
  test("wat er over is per dag tot het salaris", async () => {
    snapshot();
    renderApp();
    // 1200 − 166 − 800 = 234, over 14 dagen (vandaag t/m 17 december)
    expect(norm(within(await section("Tot je salaris")).getByTestId("per-day").textContent)).toBe("Per dag te besteden: € 16,71 (nog 14 dagen)");
  });

  test("oranje onder de eigen grens, rood onder nul; de grens blijft bewaard", async () => {
    snapshot();
    renderApp();
    const b = await section("Tot je salaris");
    const hero = within(b).getByTestId("left").closest(".hero") as HTMLElement;
    expect(hero).not.toHaveClass("low");

    const field = within(b).getByLabelText("Waarschuw onder (€)");
    await userEvent.clear(field);
    await userEvent.type(field, "300");
    expect(hero).toHaveClass("low");
    expect(localStorage.getItem("budget-warn-at")).toBe("300");
  });

  test("rood als er een tekort is", async () => {
    snapshot({ balance: 100 });
    renderApp();
    const hero = within(await section("Tot je salaris")).getByTestId("left").closest(".hero") as HTMLElement;
    expect(hero).toHaveClass("neg");
  });
});

describe("automatisch bijwerken", () => {
  test("ouder dan 6 uur: haalt bij openen één keer op", async () => {
    snapshot({ at: "2026-12-04T04:00:00Z" });
    renderApp();
    await waitFor(() => expect(sync).toHaveBeenCalledTimes(1));
  });

  test("recent opgehaald: niet", async () => {
    snapshot();
    renderApp();
    await section("Tot je salaris");
    expect(sync).not.toHaveBeenCalled();
  });
});

describe("volgende maand", () => {
  test("over bij het salaris + salaris − vaste lasten − normale uitgaven, en wat je kunt sparen", async () => {
    snapshot();
    renderApp();
    const b = await section("Na je salaris");
    // normale uitgaven: (600 + 600) in 91 dagen → 401,41 per maand
    expect(norm(within(b).getByText("Bij je salaris").parentElement?.textContent)).toBe("Bij je salaris€ 3.006,00");
    expect(norm(within(b).getByText("Normale uitgaven per maand").parentElement?.textContent)).toContain("− € 401,41");
    expect(norm(within(b).getByTestId("next-end").textContent)).toBe("€ 2.438,59");
    expect(within(b).getByText(/Je kunt ongeveer € 2.204,59 van je salaris sparen/)).toBeInTheDocument();
  });
});

describe("vergeten vaste lasten", () => {
  const withPlay = [...TX, tx("2026-10-08", -9.99, "Google Play"), tx("2026-11-08", -9.99, "Google Play")];

  test("toevoegen zet hem in de lijst met bedrag en dag", async () => {
    snapshot({ transactions: withPlay });
    renderApp();
    const b = await section("Misschien vergeten vaste lasten");
    const row = within(b).getByText("Google Play").closest(".row") as HTMLElement;
    expect(norm(row.textContent)).toContain("€ 9,99");
    await userEvent.click(within(row).getByRole("button", { name: "Toevoegen" }));

    const stored = JSON.parse(localStorage.getItem("maandbudget-v2") ?? "[]") as Item[];
    expect(stored.find((i) => i.name === "Google Play")).toMatchObject({ type: "cost", amount: 9.99, day: 8, freq: "m", cat: "Abonnement" });
    expect(screen.queryByRole("heading", { name: "Misschien vergeten vaste lasten" })).not.toBeInTheDocument();
  });

  test("negeren onthoudt de naam", async () => {
    snapshot({ transactions: withPlay });
    renderApp();
    const b = await section("Misschien vergeten vaste lasten");
    await userEvent.click(within(b).getByRole("button", { name: "Negeren" }));
    expect(JSON.parse(localStorage.getItem("budget-dismissed") ?? "[]")).toEqual(["google play"]);
    expect(screen.queryByRole("heading", { name: "Misschien vergeten vaste lasten" })).not.toBeInTheDocument();
  });
});

describe("achteraf betalen", () => {
  test("Klarna per maand en de laatste betalingen", async () => {
    snapshot({ transactions: [...TX, tx("2026-10-02", -49.99, "Klarna Bank AB"), tx("2026-11-02", -20, "Klarna Bank AB")] });
    renderApp();
    const b = await section("Achteraf betalen");
    expect(norm(within(b).getByText("oktober 2026").parentElement?.textContent)).toBe("oktober 2026€ 49,99");
    expect(norm(within(b).getByText("november 2026").parentElement?.textContent)).toBe("november 2026€ 20,00");
    expect(within(b).getByText(/zie je in de app van Klarna/)).toBeInTheDocument();
  });

  test("zonder achteraf betalen geen blok", async () => {
    snapshot();
    renderApp();
    await section("Tot je salaris");
    expect(screen.queryByRole("heading", { name: "Achteraf betalen" })).not.toBeInTheDocument();
  });
});

describe("waar je geld heen gaat", () => {
  test("per categorie in de laatste hele maand, met het verschil met de maand ervoor", async () => {
    snapshot({ transactions: [...TX, tx("2026-11-20", -60, "Argos Giessen"), tx("2026-10-21", -40, "Argos Giessen")] });
    renderApp();
    const b = await section("Waar je geld heen gaat");
    expect((within(b).getByLabelText("Maand") as HTMLSelectElement).value).toBe("2026-11");
    expect(norm(within(b).getByText("Boodschappen").closest(".line")?.textContent)).toBe("Boodschappen€ 200,00− € 100,00");
    expect(norm(within(b).getByText("Tanken").closest(".line")?.textContent)).toBe("Tanken€ 60,00+ € 20,00");

    await userEvent.selectOptions(within(b).getByLabelText("Maand"), "2026-10");
    expect(norm(within(b).getByText("Boodschappen").closest(".line")?.textContent)).toBe("Boodschappen€ 300,00+ € 200,00");
  });
});
