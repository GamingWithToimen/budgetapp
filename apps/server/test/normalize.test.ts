import { describe, expect, test } from "vitest";
import { normalizeTx } from "../src/normalize";

describe("normalizeTx", () => {
  test("DBIT wordt negatief met creditor als tegenpartij", () => {
    expect(
      normalizeTx({
        booking_date: "2026-10-25", status: "BOOK", credit_debit_indicator: "DBIT",
        transaction_amount: { amount: "50.25", currency: "EUR" }, creditor: { name: "Verzekeraar" }, remittance_information: ["polis", "123"],
      }),
    ).toEqual({ date: "2026-10-25", amount: -50.25, currency: "EUR", counterparty: "Verzekeraar", description: "polis 123", source: "bank" });
  });

  test("CRDT is positief met debtor als tegenpartij", () => {
    expect(
      normalizeTx({ booking_date: "2026-10-19", status: "BOOK", credit_debit_indicator: "CRDT", transaction_amount: { amount: "2500.5", currency: "EUR" }, debtor: { name: "Werkgever" } }),
    ).toMatchObject({ amount: 2500.5, counterparty: "Werkgever" });
  });

  test("zonder naam valt terug op remittance; zonder booking_date op value_date", () => {
    expect(
      normalizeTx({ value_date: "2026-10-01", credit_debit_indicator: "DBIT", transaction_amount: { amount: "199", currency: "NOK" }, remittance_information: ["Telenor faktura"] }),
    ).toEqual({ date: "2026-10-01", amount: -199, currency: "NOK", counterparty: "Telenor faktura", description: "Telenor faktura", source: "bank" });
  });

  test("andere valuta, niet-geboekt of ongeldig bedrag geeft null", () => {
    const base = { booking_date: "2026-10-01", credit_debit_indicator: "DBIT", creditor: { name: "X" } };
    expect(normalizeTx({ ...base, transaction_amount: { amount: "5", currency: "USD" } })).toBeNull();
    expect(normalizeTx({ ...base, status: "PDNG", transaction_amount: { amount: "5", currency: "EUR" } })).toBeNull();
    expect(normalizeTx({ ...base, transaction_amount: { amount: "abc", currency: "EUR" } })).toBeNull();
    expect(normalizeTx(null)).toBeNull();
  });

  test("lange namen worden ingekort tot 100 tekens", () => {
    const tx = normalizeTx({ booking_date: "2026-10-01", credit_debit_indicator: "DBIT", transaction_amount: { amount: "1", currency: "EUR" }, creditor: { name: "a".repeat(150) } });
    expect(tx?.counterparty).toHaveLength(100);
  });
});
