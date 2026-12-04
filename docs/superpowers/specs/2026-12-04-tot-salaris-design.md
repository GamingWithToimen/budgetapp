# Tot je salaris

**Vraag (4 dec 2026):** hoeveel heb ik deze maand over tot mijn salaris, met alle kosten die nog komen? Schat dat met
de oudere maanden.

**Keuzes van de eigenaar:** saldo automatisch van de bank, rekenen tot het volgende salaris, sparen telt niet mee.

## Berekening (packages/core/src/forecast.ts)

- **Salaris:** de bijschrijving van ≥ € 500 van dezelfde afzender in ten minste twee maanden (grootste totaal).
  Volgende salaris: dezelfde dag als de laatste keer, deze maand als het er nog niet is, anders volgende maand. Valt
  die dag in het weekend, dan de vrijdag ervoor (zo betalen werkgevers meestal).
- **Periode:** van morgen tot en met de dag vóór het salaris.
- **Vaste lasten nog te gaan:** regels uit de lijst (per maand, per 4 weken: op hun dag in de periode; per week: per
  volle week). Per kwartaal en per jaar staan niet vast genoeg; die zitten in de schatting hieronder.
- **Overige uitgaven:** het gemiddelde van wat er in dezelfde dagen van de 3 eerdere maanden is afgeschreven, zonder
  de vaste lasten hierboven (op naam), zonder sparen en zonder wat de gebruiker als eigen rekening aanvinkt. Alleen
  maanden die helemaal in de opgehaalde 90 dagen vallen tellen mee.
- **Over:** saldo − vaste lasten nog te gaan − overige uitgaven. Andere inkomsten vóór het salaris tellen niet mee
  (voorzichtig).

## Gekozen door de bouwer

- Gemiddelde in plaats van mediaan: een dure maand telt mee, dus de schatting is eerder te voorzichtig dan te ruim.
- Sparen = naam of omschrijving met "spaar", "sparen", "savings" of "sparing". Eigen rekeningen kiest de gebruiker in
  een lijstje, want de bank geeft niet aan wat van jezelf is.
- De laatste bankgegevens (transacties en saldo) blijven in de browser, net als de rest van het budget. Bijwerken gaat
  alleen met de knop, omdat banken het aantal automatische ophaalacties per dag beperken.
