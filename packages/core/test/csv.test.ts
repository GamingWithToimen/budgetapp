import { describe, expect, test } from "vitest";
import { csvToTransactions, decodeCsv, parseCsv } from "../src/csv";

const RABO_HEAD = '"IBAN/BBAN","Munt","Volgnr","Datum","Bedrag","Naam tegenpartij","Omschrijving-1"';

describe("parseCsv", () => {
  test('quotes met "" en ; als scheiding', () => {
    expect(parseCsv('a;"b""c";d\n1;2;3')).toEqual([["a", 'b"c', "d"], ["1", "2", "3"]]);
  });
  test("komma als scheiding en CRLF", () => {
    expect(parseCsv('"a","b"\r\n"1","2"\r\n')).toEqual([["a", "b"], ["1", "2"]]);
  });
  test("komma binnen quotes blijft in het veld", () => {
    expect(parseCsv('a,b\n"1,5",2')).toEqual([["a", "b"], ["1,5", "2"]]);
  });
});

describe("decodeCsv", () => {
  test("valt terug op windows-1252", () => {
    expect(decodeCsv(new Uint8Array([0x45, 0x80]).buffer)).toBe("E€");
  });
  test("haalt BOM weg", () => {
    expect(decodeCsv(new TextEncoder().encode("﻿a;b").buffer as ArrayBuffer)).toBe("a;b");
  });
});

describe("csvToTransactions", () => {
  test("rabobank: kolommen herkend, teken en bedrag", () => {
    const csv = `${RABO_HEAD}\n"NL00RABO","EUR","1","2026-10-25","-50,25","Verzekeraar","polis"\n"NL00RABO","EUR","2","2026-10-19","+2.500,50","Werkgever",""`;
    expect(csvToTransactions(csv)).toEqual([
      { date: "2026-10-25", amount: -50.25, currency: "EUR", counterparty: "Verzekeraar", description: "polis", source: "rabobank-csv" },
      { date: "2026-10-19", amount: 2500.5, currency: "EUR", counterparty: "Werkgever", description: "", source: "rabobank-csv" },
    ]);
  });

  test("rabobank: lege tegenpartij valt terug op omschrijving-1", () => {
    const csv = `${RABO_HEAD}\n"NL00RABO","EUR","1","2026-10-05","-8,99","","Disney Plus"`;
    expect(csvToTransactions(csv)?.[0]?.counterparty).toBe("Disney Plus");
  });

  test("rabobank: regels zonder geldig bedrag worden overgeslagen", () => {
    const csv = `${RABO_HEAD}\n"NL00RABO","EUR","1","2026-10-05","x","A",""\n"NL00RABO","EUR","2","2026-10-06","-1,00","B",""`;
    expect(csvToTransactions(csv)?.map((t) => t.counterparty)).toEqual(["B"]);
  });

  test("onbekend formaat geeft null", () => {
    expect(csvToTransactions("foo,bar\n1,2")).toBeNull();
    expect(csvToTransactions("")).toBeNull();
  });
});
