import type { Item } from "@budget/core";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import App from "../src/App";
import { I18nProvider } from "../src/i18n";

const renderApp = () => render(<I18nProvider><App /></I18nProvider>);
const stored = (): Item[] => JSON.parse(localStorage.getItem("maandbudget-v2") ?? "[]");
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
type Route = (init?: RequestInit) => Response | Promise<Response>;

let routes: Record<string, Route>;
let fetchMock: ReturnType<typeof vi.fn>;

const RABO = { key: "NL:Rabobank", name: "Rabobank", country: "NL", validUntil: "2027-05-27T12:00:00Z", accounts: 1 };

beforeEach(() => {
  routes = { "GET /api/banks": () => json({ configured: true, banks: [] }) };
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const route = routes[`${init?.method ?? "GET"} ${url}`];
    if (!route) throw new TypeError("geen route: " + url);
    return route(init);
  });
  vi.stubGlobal("fetch", fetchMock);
  history.replaceState(null, "", "/");
});

describe("Banken-blok", () => {
  test("toont status en 'geldig tot' in de taal van de app", async () => {
    routes["GET /api/banks"] = () => json({ configured: true, banks: [RABO] });
    renderApp();
    expect(await screen.findByText("Rabobank")).toBeInTheDocument();
    expect(screen.getByText("Toestemming geldig tot 27-05-2027")).toBeInTheDocument();
  });

  test("verlopen toestemming toont 'verlopen' en 'Opnieuw koppelen'", async () => {
    routes["GET /api/banks"] = () => json({ configured: true, banks: [{ ...RABO, validUntil: "2020-01-01T00:00:00Z" }] });
    renderApp();
    expect(await screen.findByText("Toestemming verlopen")).toBeInTheDocument();
    expect(screen.getByText("Opnieuw koppelen")).toBeInTheDocument();
  });

  test("server niet bereikbaar: melding, rest van de app werkt", async () => {
    routes["GET /api/banks"] = () => {
      throw new TypeError("Failed to fetch");
    };
    renderApp();
    expect(await screen.findByText(/Bankkoppeling niet beschikbaar/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mijn maand" })).toBeInTheDocument();
  });

  test("niet ingesteld: uitleg in plaats van knoppen", async () => {
    routes["GET /api/banks"] = () => json({ configured: false, banks: [] });
    renderApp();
    expect(await screen.findByText(/nog niet ingesteld/)).toBeInTheDocument();
    expect(screen.queryByText("Rabobank koppelen")).not.toBeInTheDocument();
  });

  test("Rabobank koppelen stuurt door naar de bank", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, search: "" });
    routes["POST /api/connect"] = (init) => {
      expect(JSON.parse(init?.body as string)).toEqual({ name: "Rabobank", country: "NL" });
      return json({ url: "https://bank/login" });
    };
    renderApp();
    await userEvent.click(await screen.findByText("Rabobank koppelen"));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://bank/login"));
  });

  test("SpareBank 1 koppelen: keuzelijst uit /api/aspsps", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, search: "" });
    routes["GET /api/aspsps?country=NO"] = () => json({ aspsps: [{ name: "SpareBank 1 SR-Bank", country: "NO" }, { name: "SpareBank 1 Østlandet", country: "NO" }] });
    routes["POST /api/connect"] = (init) => {
      expect(JSON.parse(init?.body as string)).toEqual({ name: "SpareBank 1 Østlandet", country: "NO" });
      return json({ url: "https://bankid/login" });
    };
    renderApp();
    await userEvent.click(await screen.findByText("SpareBank 1 koppelen"));
    await userEvent.selectOptions(await screen.findByLabelText("Kies je SpareBank 1-bank"), "SpareBank 1 Østlandet");
    await userEvent.click(screen.getByText("Koppelen"));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://bankid/login"));
  });

  test("Bank bijwerken opent 'Kies wat vast is' met gegroepeerde transacties", async () => {
    routes["GET /api/banks"] = () => json({ configured: true, banks: [RABO] });
    routes["POST /api/sync"] = (init) => {
      expect(init?.body).toBe("{}");
      expect((init?.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
      return json({
        transactions: [
          { date: "2026-10-09", amount: -10.99, currency: "EUR", counterparty: "Netflix", description: "", source: "bank" },
          { date: "2026-11-09", amount: -10.99, currency: "EUR", counterparty: "Netflix", description: "", source: "bank" },
        ],
        errors: [],
      });
    };
    renderApp();
    await userEvent.click(await screen.findByText("Bank bijwerken"));
    expect(await screen.findByRole("heading", { name: "Kies wat vast is" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: /Netflix/ }));
    await userEvent.click(screen.getByText("Aangevinkte overnemen"));
    expect(stored()).toEqual([expect.objectContaining({ name: "Netflix", amount: 10.99, day: 9 })]);
  });

  test("sync met verlopen bank toont melding met de banknaam", async () => {
    routes["GET /api/banks"] = () => json({ configured: true, banks: [RABO] });
    routes["POST /api/sync"] = () => json({ transactions: [], errors: [{ bank: "NL:Rabobank", error: "expired" }] });
    renderApp();
    await userEvent.click(await screen.findByText("Bank bijwerken"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Opnieuw koppelen nodig bij: Rabobank");
    expect(screen.getByRole("heading", { name: "Mijn maand" })).toBeInTheDocument();
  });

  test("ontkoppelen na bevestiging", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    let banks = [RABO];
    routes["GET /api/banks"] = () => json({ configured: true, banks });
    routes["DELETE /api/banks/NL%3ARabobank"] = () => {
      banks = [];
      return new Response(null, { status: 204 });
    };
    renderApp();
    await userEvent.click(await screen.findByText("Ontkoppelen"));
    await waitFor(() => expect(screen.queryByText("Ontkoppelen")).not.toBeInTheDocument());
  });

  test("?connected= in de URL geeft melding en wordt opgeschoond", async () => {
    history.replaceState(null, "", "/?connected=Rabobank");
    renderApp();
    expect(await screen.findByRole("alert")).toHaveTextContent("Rabobank is gekoppeld.");
    expect(window.location.search).toBe("");
  });
});

describe("NOK-koers", () => {
  test("'0,085' wordt opgeslagen als 0.085", async () => {
    renderApp();
    const input = screen.getByLabelText("Koers: 1 NOK in euro");
    await userEvent.type(input, "0,085");
    await userEvent.tab();
    expect(localStorage.getItem("budget-nok-eur")).toBe("0.085");
  });

  test("totaal verandert al tijdens het typen", async () => {
    localStorage.setItem("maandbudget-v2", JSON.stringify([
      { type: "income", name: "Loon", amount: 100, currency: "EUR" },
      { type: "cost", name: "Telefoon", amount: 1000, currency: "NOK" },
    ]));
    renderApp();
    await userEvent.type(screen.getByLabelText("Koers: 1 NOK in euro"), "0,05");
    expect(document.getElementById("left")?.textContent?.replace(/\s/g, " ")).toBe("€ 50,00");
    expect(localStorage.getItem("budget-nok-eur")).toBe("0.05");
  });

  test("geen foutmelding halverwege het typen", async () => {
    renderApp();
    await userEvent.type(screen.getByLabelText("Koers: 1 NOK in euro"), "0,");
    expect(screen.queryByText("Vul een geldige koers in, bijvoorbeeld 0,085.")).not.toBeInTheDocument();
  });

  test("omrekenen: 1000 kronen laat het bedrag in euro zien", async () => {
    renderApp();
    await userEvent.type(screen.getByLabelText("Koers: 1 NOK in euro"), "0,085");
    await userEvent.type(screen.getByLabelText("Omrekenen: bedrag in NOK"), "1000");
    expect(screen.getByTestId("nok-result").textContent?.replace(/\s/g, " ")).toBe("NOK 1.000,00 = € 85,00");
  });

  test("omrekenen werkt mee als de koers verandert", async () => {
    renderApp();
    await userEvent.type(screen.getByLabelText("Koers: 1 NOK in euro"), "0,1");
    await userEvent.type(screen.getByLabelText("Omrekenen: bedrag in NOK"), "1.000,50");
    expect(screen.getByTestId("nok-result")).toHaveTextContent("€ 100,05");
  });

  test("omrekenen zonder koers vraagt eerst om een koers", async () => {
    renderApp();
    await userEvent.type(screen.getByLabelText("Omrekenen: bedrag in NOK"), "1000");
    expect(screen.getByTestId("nok-result")).toHaveTextContent("Vul eerst de koers in.");
  });

  test("ongeldige koers geeft foutmelding en slaat niets op", async () => {
    renderApp();
    await userEvent.type(screen.getByLabelText("Koers: 1 NOK in euro"), "abc");
    await userEvent.tab();
    expect(screen.getByText("Vul een geldige koers in, bijvoorbeeld 0,085.")).toBeInTheDocument();
    expect(localStorage.getItem("budget-nok-eur")).toBeNull();
  });
});
