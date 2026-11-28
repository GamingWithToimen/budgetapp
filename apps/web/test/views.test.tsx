import type { Item } from "@budget/core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import App from "../src/App";
import { I18nProvider } from "../src/i18n";

const item = (p: Partial<Item>): Item => ({
  id: Math.random().toString(36), type: "cost", name: "n", amount: 10, day: null, freq: "m", cat: "Overig", currency: "EUR", ...p,
});
const seed = (items: Item[]) => localStorage.setItem("maandbudget-v2", JSON.stringify(items));
const renderApp = () => render(<I18nProvider><App /></I18nProvider>);
const stored = (): Item[] => JSON.parse(localStorage.getItem("maandbudget-v2") ?? "[]");
const norm = (s: string | null | undefined) => (s ?? "").replace(/\s/g, " ");

describe("Overzicht", () => {
  test("over = inkomsten − lasten", () => {
    seed([item({ type: "income", amount: 100 }), item({ amount: 30 })]);
    renderApp();
    expect(norm(document.getElementById("left")?.textContent)).toBe("€ 70,00");
  });

  test("zonder inkomen '€ –' en 'Vul eerst je inkomen in'", () => {
    seed([item({ amount: 30 })]);
    renderApp();
    expect(document.getElementById("left")?.textContent).toBe("€ –");
    expect(document.querySelector(".hero")).toHaveTextContent("Vul eerst je inkomen in");
  });

  test("telt ontbrekende bedragen", () => {
    seed([item({ amount: null }), item({ amount: null, type: "income" })]);
    renderApp();
    expect(screen.getByText("Nog 2 bedragen in te vullen. Het totaal is nog niet compleet.")).toBeInTheDocument();
  });

  test("NOK zonder koers geeft waarschuwing", () => {
    seed([item({ currency: "NOK", amount: 199 })]);
    renderApp();
    expect(screen.getByText(/1 regel in NOK telt niet mee/)).toHaveTextContent("De koers kon niet worden opgehaald.");
  });

  test("afschrijvingen gesorteerd op dag, zonder dag achteraan", () => {
    seed([item({ name: "C" }), item({ name: "B", day: 20 }), item({ name: "A", day: 5 })]);
    renderApp();
    const names = [...document.querySelectorAll("button.row .n")].map((n) => n.firstChild?.textContent);
    expect(names).toEqual(["A", "B", "C"]);
  });

  test("taalwissel vertaalt het scherm", async () => {
    renderApp();
    await userEvent.selectOptions(screen.getByLabelText("Taal"), "en");
    expect(document.querySelector(".hero")).toHaveTextContent("Left after fixed costs");
  });
});

describe("Menu", () => {
  test("aria-current op de actieve knop", async () => {
    renderApp();
    const nav = screen.getByRole("navigation");
    expect(within(nav).getByText("Overzicht")).toHaveAttribute("aria-current", "page");
    await userEvent.click(within(nav).getByText("Lasten"));
    expect(within(nav).getByText("Lasten")).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByText("Overzicht")).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("heading", { name: "Vaste lasten" })).toBeInTheDocument();
  });
});

describe("Formulier", () => {
  test("validatie", async () => {
    renderApp();
    await userEvent.click(screen.getByText("+ Nieuw"));
    await userEvent.click(screen.getByText("Opslaan"));
    expect(screen.getByRole("alert")).toHaveTextContent("Vul een omschrijving in.");
    await userEvent.type(screen.getByLabelText("Omschrijving"), "Huur");
    await userEvent.type(screen.getByLabelText("Bedrag"), "12,345");
    await userEvent.click(screen.getByText("Opslaan"));
    expect(screen.getByRole("alert")).toHaveTextContent("Vul een geldig bedrag in");
    await userEvent.clear(screen.getByLabelText("Bedrag"));
    await userEvent.type(screen.getByLabelText("Dag van de maand"), "40");
    await userEvent.click(screen.getByText("Opslaan"));
    expect(screen.getByRole("alert")).toHaveTextContent("Kies een dag van 1 tot en met 31.");
  });

  test("toevoegen met valuta en frequentie", async () => {
    renderApp();
    await userEvent.click(screen.getByText("+ Nieuw"));
    await userEvent.type(screen.getByLabelText("Omschrijving"), "Telenor");
    await userEvent.type(screen.getByLabelText("Bedrag"), "199,00");
    await userEvent.selectOptions(screen.getByLabelText("Valuta"), "NOK");
    await userEvent.selectOptions(screen.getByLabelText("Hoe vaak"), "k");
    await userEvent.type(screen.getByLabelText("Dag van de maand"), "3");
    await userEvent.click(screen.getByText("Opslaan"));
    expect(stored()).toEqual([expect.objectContaining({ name: "Telenor", amount: 199, currency: "NOK", freq: "k", day: 3, type: "cost" })]);
    expect(screen.getByRole("heading", { name: "Mijn maand" })).toBeInTheDocument();
  });

  test("wijzigen vanuit de lijst gaat terug naar de lijst", async () => {
    seed([item({ name: "Huur", amount: 800, type: "cost" })]);
    renderApp();
    await userEvent.click(within(screen.getByRole("navigation")).getByText("Lasten"));
    await userEvent.click(screen.getByText("Huur"));
    const amount = screen.getByLabelText("Bedrag");
    expect(amount).toHaveValue("800");
    await userEvent.clear(amount);
    await userEvent.type(amount, "850,50");
    await userEvent.click(screen.getByText("Opslaan"));
    expect(stored()[0]?.amount).toBe(850.5);
    expect(screen.getByRole("heading", { name: "Vaste lasten" })).toBeInTheDocument();
  });

  test("verwijderen vraagt bevestiging", async () => {
    seed([item({ name: "Huur" })]);
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderApp();
    await userEvent.click(screen.getByText("Huur"));
    await userEvent.click(screen.getByText("Verwijderen"));
    expect(stored()).toHaveLength(1);
    await userEvent.click(screen.getByText("Verwijderen"));
    expect(confirm).toHaveBeenLastCalledWith('"Huur" verwijderen?');
    expect(stored()).toHaveLength(0);
  });
});
