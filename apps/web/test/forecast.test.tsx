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

const RABO = { key: "NL:Rabobank", name: "Rabobank", country: "NL", validUntil: "2027-05-27T12:00:00Z", accounts: 1 };
const TX = [
  tx("2026-09-20", 2749, "InnovaWare"),
  tx("2026-10-18", 2449, "InnovaWare"),
  tx("2026-11-19", 2772, "InnovaWare"),
  tx("2026-09-10", -100, "Jumbo"),
  tx("2026-10-10", -300, "Jumbo"),
  tx("2026-11-10", -200, "Jumbo"),
  tx("2026-11-12", -600, "TIJME LUCCA VERVOORT"),
];
const SYNC = { transactions: TX, balances: [{ bank: "NL:Rabobank", amount: 1200, currency: "EUR" }], since: "2026-09-05", errors: [] };
const ITEMS: Item[] = [{ id: "a", type: "cost", name: "ASR", amount: 166, day: 15, freq: "m", cat: "Verzekering", currency: "EUR" }];

let routes: Record<string, (init?: RequestInit) => Response>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T12:00:00+01:00"));
  routes = {
    "GET /api/banks": () => json({ configured: true, banks: [RABO] }),
    "GET /api/rate": () => json({ nokEur: 0.08, date: "2026-12-04", source: "ECB" }),
    "POST /api/sync": () => json(SYNC),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const route = routes[`${init?.method ?? "GET"} ${url}`];
      if (!route) throw new TypeError("geen route: " + url);
      return route(init);
    }),
  );
  localStorage.setItem("maandbudget-v2", JSON.stringify(ITEMS));
});
afterEach(() => vi.useRealTimers());

const block = async () => (await screen.findByRole("heading", { name: "Tot je salaris" })).closest("section") as HTMLElement;

describe("Tot je salaris", () => {
  test("ophalen bij de bank: saldo min vaste lasten min de schatting uit eerdere maanden", async () => {
    renderApp();
    const b = await block();
    expect(within(b).getByText(/Haal je saldo en transacties op/)).toBeInTheDocument();

    await userEvent.click(within(b).getByRole("button", { name: "Ophalen" }));

    // 1200 − ASR 166 − aangevinkt (standaard vorige maand: Jumbo 200 + overboeking 600) = 234
    await waitFor(() => expect(norm(within(b).getByTestId("left").textContent)).toBe("€ 234,00"));
    expect(norm(within(b).getByText(/Over tot/).textContent)).toBe("Over tot vrijdag 18 december");
    expect(norm(within(b).getByText("Saldo nu").parentElement?.textContent)).toContain("€ 1.200,00");
    expect(within(b).getByText(/ASR/)).toBeInTheDocument();
    expect(within(b).getByText(/wat je aanvinkt; standaard dezelfde dagen vorige maand/)).toBeInTheDocument();
    expect(within(b).getByText(/Salaris van InnovaWare verwacht op vrijdag 18 december/)).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? "null")).toMatchObject({ since: "2026-09-05", balances: [{ amount: 1200 }] });
  });

  test("een overboeking naar de eigen rekening uitvinken telt niet meer als uitgave en blijft bewaard", async () => {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ transactions: TX, balances: [{ bank: "NL:Rabobank", amount: 1200, currency: "EUR" }], since: "2026-09-05", at: "2026-12-04T11:00:00Z" }));
    renderApp();
    const b = await block();
    expect(norm(within(b).getByTestId("left").textContent)).toBe("€ 234,00");

    await userEvent.click(within(b).getByText("Eigen rekeningen niet meetellen"));
    await userEvent.click(within(b).getByRole("checkbox", { name: /^TIJME LUCCA VERVOORT/ }));

    // 1200 − 166 − Jumbo 200 = 834
    expect(norm(within(b).getByTestId("left").textContent)).toBe("€ 834,00");
    expect(JSON.parse(localStorage.getItem("budget-own-accounts") ?? "[]")).toEqual(["tijme lucca vervoort"]);
  });

  test("sparen telt nooit mee en staat niet in het lijstje", async () => {
    const withSavings = [...TX, tx("2026-11-11", -1000, "Vrij Spaargeld")];
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ transactions: withSavings, balances: [{ bank: "NL:Rabobank", amount: 1200, currency: "EUR" }], since: "2026-09-05", at: "2026-12-04T11:00:00Z" }));
    renderApp();
    const b = await block();
    expect(norm(within(b).getByTestId("left").textContent)).toBe("€ 234,00");
    await userEvent.click(within(b).getByText("Eigen rekeningen niet meetellen"));
    expect(within(b).queryByRole("checkbox", { name: /Spaargeld/ })).not.toBeInTheDocument();
  });

  test("bijwerken haalt opnieuw op; een fout bij de bank wordt gemeld", async () => {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ transactions: TX, balances: [{ bank: "NL:Rabobank", amount: 1200, currency: "EUR" }], since: "2026-09-05", at: "2026-12-04T11:00:00Z" }));
    routes["POST /api/sync"] = () => json({ ...SYNC, transactions: [], balances: [], errors: [{ bank: "NL:Rabobank", error: "expired" }] });
    renderApp();
    const b = await block();
    await userEvent.click(within(b).getByRole("button", { name: "Bijwerken" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Opnieuw koppelen nodig bij: Rabobank.");
    // De vorige gegevens blijven staan als de bank niets gaf.
    expect(norm(within(await block()).getByTestId("left").textContent)).toBe("€ 234,00");
  });

  test("te vaak opgehaald: zegt dat het later weer kan, de gegevens blijven staan", async () => {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ transactions: TX, balances: [{ bank: "NL:Rabobank", amount: 1200, currency: "EUR" }], since: "2026-09-05", at: "2026-12-04T11:00:00Z" }));
    routes["POST /api/sync"] = () => json({ ...SYNC, transactions: [], balances: [], errors: [{ bank: "NL:Rabobank", error: "limit" }] });
    renderApp();
    await userEvent.click(within(await block()).getByRole("button", { name: "Bijwerken" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Rabobank staat vandaag geen nieuwe ophaalactie meer toe. Probeer het later opnieuw; je laatste gegevens blijven staan.");
  });

  test("een last per week toont 'per week' in plaats van een dag", async () => {
    localStorage.setItem("maandbudget-v2", JSON.stringify([...ITEMS, { id: "s", type: "cost", name: "Basic-Fit", amount: 10, day: 28, freq: "w", cat: "Overig", currency: "EUR" }]));
    const withGym = [...TX, tx("2026-11-24", -10, "Basic-Fit")];
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ transactions: withGym, balances: [{ bank: "NL:Rabobank", amount: 1200, currency: "EUR" }], since: "2026-09-05", at: "2026-12-04T11:00:00Z" }));
    renderApp();
    const line = within(await block()).getAllByText("Basic-Fit").map((e) => e.closest(".line.sub")).find(Boolean) as HTMLElement;
    expect(norm(line.textContent)).toBe("Basic-Fit · per week, 1× tot je salaris− € 10,00");
  });

  test("overige uitgaven klappen open; telt precies wat aangevinkt is en blijft bewaard", async () => {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ transactions: TX, balances: [{ bank: "NL:Rabobank", amount: 1200, currency: "EUR" }], since: "2026-09-05", at: "2026-12-04T11:00:00Z" }));
    renderApp();
    const b = await block();
    await userEvent.click(within(b).getByText("Overige uitgaven (schatting)"));
    const details = within(b).getByText("Overige uitgaven (schatting)").closest("details") as HTMLElement;
    expect(details).toHaveAttribute("open");
    // november: Jumbo 200 + overboeking 600
    expect(norm(within(details).getByText("5 nov – 17 nov").parentElement?.textContent)).toBe("5 nov – 17 nov€ 800,00");

    const transfer = within(details).getByRole("checkbox", { name: /12 nov TIJME LUCCA VERVOORT/ });
    expect(transfer).toBeChecked();
    await userEvent.click(transfer);

    expect(norm(within(details).getByText("5 nov – 17 nov").parentElement?.textContent)).toBe("5 nov – 17 nov€ 200,00");
    expect(norm(within(b).getByTestId("left").textContent)).toBe("€ 834,00");

    // Een afschrijving uit oktober aanvinken telt er helemaal bij.
    const october = within(details).getByRole("checkbox", { name: /10 okt Jumbo/ });
    expect(october).not.toBeChecked();
    await userEvent.click(october);
    expect(norm(within(details).getByTestId("sum").textContent)).toBe("Aangevinkt: € 200,00 + € 300,00 + € 0,00 = € 500,00");
    expect(norm(within(b).getByTestId("left").textContent)).toBe("€ 534,00");
    expect(JSON.parse(localStorage.getItem("budget-picked-tx") ?? "{}")).toEqual({
      "2026-11-12|-600|TIJME LUCCA VERVOORT": false,
      "2026-10-10|-300|Jumbo": true,
    });
  });

  test("tanken om de 2 weken zit al in de schatting en telt niet dubbel", async () => {
    localStorage.setItem("maandbudget-v2", JSON.stringify([...ITEMS, { id: "t", type: "cost", name: "Tanken", amount: 60, day: 28, freq: "t", cat: "Vervoer", currency: "EUR" }]));
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ transactions: TX, balances: [{ bank: "NL:Rabobank", amount: 1200, currency: "EUR" }], since: "2026-09-05", at: "2026-12-04T11:00:00Z" }));
    renderApp();
    const b = await block();
    expect(norm(within(b).getByTestId("left").textContent)).toBe("€ 234,00");
    expect(within(b).getByText(/Tanken zit al in de schatting/)).toBeInTheDocument();
  });

  test("zonder bankkoppeling en zonder gegevens geen blok", async () => {
    routes["GET /api/banks"] = () => json({ configured: true, banks: [] });
    renderApp();
    await screen.findByText("Nog geen bank gekoppeld.");
    expect(screen.queryByRole("heading", { name: "Tot je salaris" })).not.toBeInTheDocument();
  });
});
