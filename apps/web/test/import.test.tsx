import type { Item } from "@budget/core";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import App from "../src/App";
import { I18nProvider } from "../src/i18n";

const renderApp = () => render(<I18nProvider><App /></I18nProvider>);
const stored = (): Item[] => JSON.parse(localStorage.getItem("maandbudget-v2") ?? "[]");
const RABO = [
  '"IBAN/BBAN","Munt","Datum","Bedrag","Naam tegenpartij","Omschrijving-1"',
  '"NL00RABO","EUR","2026-09-09","-9,99","Netflix",""',
  '"NL00RABO","EUR","2026-10-09","-10,99","Netflix",""',
  '"NL00RABO","EUR","2026-10-19","+2.500,50","Werkgever",""',
].join("\n");
const csvFile = (text: string) => new File([text], "transacties.csv", { type: "text/csv" });
const jsonFile = (text: string) => new File([text], "backup.json", { type: "application/json" });

describe("CSV-import", () => {
  test("onbekend bestand geeft melding en blijft op overzicht", async () => {
    renderApp();
    await userEvent.upload(screen.getByTestId("csv-input"), csvFile("foo,bar\n1,2"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Dit bestand herken ik niet.");
    expect(screen.getByRole("heading", { name: "Mijn maand" })).toBeInTheDocument();
  });

  test("toont kandidaten; alleen aangevinkt wordt overgenomen", async () => {
    renderApp();
    await userEvent.upload(screen.getByTestId("csv-input"), csvFile(RABO));
    expect(await screen.findByRole("heading", { name: "Kies wat vast is" })).toBeInTheDocument();
    expect(screen.getByText(/Uitgave · 2× · laatst 2026-10-09/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: /Netflix/ }));
    await userEvent.click(screen.getByText("Aangevinkte overnemen"));
    expect(stored()).toEqual([expect.objectContaining({ name: "Netflix", amount: 10.99, day: 9, type: "cost", freq: "m" })]);
    expect(screen.getByRole("alert")).toHaveTextContent("1 regel(s) overgenomen.");
  });

  test("keuzelijst staat standaard op de regel met dezelfde naam", async () => {
    localStorage.setItem("maandbudget-v2", JSON.stringify([{ type: "cost", name: "netflix", amount: 9.99, day: 1, freq: "m", cat: "Abonnement" }]));
    renderApp();
    await userEvent.upload(screen.getByTestId("csv-input"), csvFile(RABO));
    const select = await screen.findByLabelText("Koppel Netflix");
    expect((select as HTMLSelectElement).selectedOptions[0]?.textContent).toBe("Bijwerken: netflix");
    await userEvent.click(screen.getByRole("checkbox", { name: /Netflix/ }));
    await userEvent.click(screen.getByText("Aangevinkte overnemen"));
    expect(stored()).toEqual([expect.objectContaining({ name: "netflix", amount: 10.99, day: 9, cat: "Abonnement" })]);
  });

  test("annuleren verandert niets", async () => {
    renderApp();
    await userEvent.upload(screen.getByTestId("csv-input"), csvFile(RABO));
    await userEvent.click(await screen.findByText("Annuleren"));
    expect(stored()).toEqual([]);
    expect(screen.getByRole("heading", { name: "Mijn maand" })).toBeInTheDocument();
  });
});

describe("Back-up", () => {
  test("terugzetten na bevestiging vervangt de gegevens", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderApp();
    await userEvent.upload(screen.getByTestId("backup-input"), jsonFile(JSON.stringify([{ type: "income", name: "Loon", amount: 2000 }])));
    await waitFor(() => expect(stored()).toEqual([expect.objectContaining({ name: "Loon", currency: "EUR" })]));
    expect(window.confirm).toHaveBeenCalledWith("Je huidige gegevens vervangen door 1 regels uit de back-up?");
  });

  test("niet bevestigen verandert niets", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderApp();
    await userEvent.upload(screen.getByTestId("backup-input"), jsonFile(JSON.stringify([{ type: "income", name: "Loon", amount: 2000 }])));
    await waitFor(() => expect(window.confirm).toHaveBeenCalled());
    expect(stored()).toEqual([]);
  });

  test("ongeldig bestand geeft melding", async () => {
    renderApp();
    await userEvent.upload(screen.getByTestId("backup-input"), jsonFile("{kapot"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Dit is geen geldig back-upbestand.");
  });

  test("downloaden maakt een JSON-bestand met de datum", async () => {
    localStorage.setItem("maandbudget-v2", JSON.stringify([{ type: "income", name: "Loon", amount: 2000 }]));
    const createUrl = vi.fn(() => "blob:x");
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toMatch(/^budget-backup-\d{4}-\d{2}-\d{2}\.json$/);
    });
    renderApp();
    await userEvent.click(screen.getByText("Back-up downloaden"));
    expect(click).toHaveBeenCalledOnce();
    const blob = (createUrl.mock.calls[0] as unknown as [Blob])[0];
    expect(JSON.parse(await blob.text())).toEqual([expect.objectContaining({ name: "Loon" })]);
  });
});
