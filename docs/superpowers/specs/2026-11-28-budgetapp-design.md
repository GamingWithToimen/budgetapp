# Ontwerp: Budgetapp met bankkoppeling (Rabobank + SpareBank 1)

Datum: 2026-11-28 · Status: goedgekeurd

## Doel en waarom

Een exacte namaak van `budgetapp.html` (maandbudget: vaste lasten vs. inkomsten), herbouwd in
React + TypeScript, met één toevoeging: een knop die vaste lasten en inkomsten automatisch
bijwerkt vanuit Rabobank (NL) en SpareBank 1 (NO). Dat gebeurt op dezelfde manier als de bestaande
CSV-import: jij kiest wat vast is, de app werkt de bedragen en dagen bij.

## Doelen

- Alle huidige functies blijven, en zien er precies zo uit (zelfde kleuren, layout en teksten,
  mobiel-eerst, menu onderin):
  - overzicht "Over na vaste lasten", met kaarten voor Inkomsten en Vaste lasten
  - afschrijvingen gesorteerd op dag, met een waarschuwing bij ontbrekende bedragen
  - lijsten per soort, en een formulier om regels toe te voegen, te wijzigen en te verwijderen
    (soort, omschrijving, bedrag, frequentie, dag, categorie)
  - frequenties omgerekend naar een bedrag per maand (week, 4 weken, maand, kwartaal, jaar)
  - Rabobank-CSV importeren, met het scherm "Kies wat vast is"
  - back-up downloaden en terugzetten (JSON), compatibel met bestaande back-ups (`maandbudget-v2`)
- Nieuw: de knop **"Bank bijwerken"**. Die haalt de transacties van de laatste 90 dagen op bij alle
  gekoppelde rekeningen en toont ze in hetzelfde scherm "Kies wat vast is".
- Nieuw: rekeningen koppelen en opnieuw koppelen (de toestemming verloopt na 90–180 dagen).
- Nieuw: een CSV-import voor SpareBank 1.
- Nieuw: valuta per regel (EUR of NOK). Totalen staan in euro's, omgerekend met een NOK→EUR-koers
  die je zelf instelt.
- Nieuw: drie talen, Nederlands, Engels en Noors (bokmål). Je wisselt via een taalkeuze die
  onthouden wordt; de standaard volgt de browsertaal en valt terug op Nederlands. Alle teksten staan
  in vertaalbestanden (`nl.ts`, `en.ts`, `nb.ts`), en ook bedragen en datums volgen de taal
  (`Intl` met nl-NL, en-GB of nb-NO). Reden: de app moet ook bruikbaar zijn voor Noorse gebruikers van SpareBank 1
  en de app.

## Niet-doelen

- Betalingen doen, saldo tonen, live uitgaven bijhouden.
- Hosting voor gebruik op je telefoon. De app draait op je eigen pc; dat kan later.
- Aparte gebruikersaccounts. Er is één gezamenlijk budget op dezelfde pc; ieder koppelt de eigen
  bank met de eigen login (Rabo Bankieren of BankID). Dit is een keuze van Claude.

## Anti-doelen (dan is het mislukt, ook als het werkt)

- Je budget wordt naar een server of externe partij gestuurd. Alleen transacties gaan van de bank
  naar jouw eigen pc.
- Geheimen of persoonlijke gegevens komen in GitHub terecht: sleutels, `.env`, koppelsessies, maar
  ook de startgegevens uit de huidige html (salaris, werkgever, kenteken).
- De server is bereikbaar vanaf andere apparaten in het netwerk.

## Aanpakken (overwogen)

| | Aanpak | Afweging |
|---|---|---|
| **A (gekozen)** | Beide banken via Enable Banking (restricted mode, gratis voor je eigen rekeningen) | Eén koppeling, het minste werk en onderhoud; een gereguleerde derde partij ziet de transacties |
| B | Rabobank via Enable Banking, SpareBank 1 via zijn eigen API | Geen derde partij voor SB1, maar twee koppelingen en twee manieren van inloggen; geen meerwaarde voor vaste lasten |
| C | De PSD2-API van Rabobank rechtstreeks | Vereist een vergunning als AISP bij DNB; valt af |

Gekozen door de gebruiker: **A**. Taal voor de schermen, gekozen door de gebruiker:
**React + TypeScript**.

## Architectuur

```
budgetapp/                      (npm workspaces, privé GitHub-repo)
├─ packages/core/   TypeScript  gedeelde logica: types, clean(), parseAmount(), parseCsv(),
│                               herkenning van CSV-formaten, groepering "terugkerend"
├─ apps/web/        React + TS  (Vite) schermen, 1-op-1 met de huidige html; budget in localStorage
└─ apps/server/     Node + TS   (Express) alleen de bankkoppeling; luistert op 127.0.0.1
```

**Belangrijkste idee:** bank en CSV leveren allebei dezelfde lijst `Transaction[]`
(`datum, bedrag met teken, valuta, tegenpartij, omschrijving, bron`). De bestaande groepering uit
`importCsv` gaat naar `core` en voedt het scherm "Kies wat vast is". Er is dus één pad voor alle
bronnen.

### Server (apps/server)

- **Authenticatie bij Enable Banking:** een JWT (RS256), ondertekend met de private key van je
  Enable Banking-app. De key (`.pem`) en het app-id staan in `.env`, en beide staan in `.gitignore`.
- **Endpoints:**
  - `GET  /api/banks`: koppelstatus per bank, inclusief de vervaldatum van de toestemming.
  - `GET  /api/aspsps?country=NO`: de lijst met banken van Enable Banking, om de juiste
    SpareBank 1-bank te kiezen. SpareBank 1 is een alliantie van meerdere banken.
  - `POST /api/connect`: `{name, country}` gaat naar Enable Banking `POST /auth` en geeft de
    redirect-URL terug.
  - `GET  /api/callback?code&state`: roept `POST /sessions` aan en slaat de sessie en de
    rekeningen op.
  - `POST /api/sync`: roept per rekening `GET /accounts/{id}/transactions?date_from=−90d` aan en
    geeft een genormaliseerde `Transaction[]` terug.
- **Opslag:** `data/sessions.json` (in .gitignore). Daarin staan alleen het sessie-id, de rekeningen
  en de vervaldatum, geen transacties.
- **Normalisatie:** `DBIT` wordt negatief en `CRDT` positief. Als tegenpartij geldt
  `creditor.name` of `debtor.name`, met `remittance_information` als terugvaloptie. De datum is
  `booking_date`, met `value_date` als terugvaloptie.
- **Productie:** de server serveert ook de gebouwde frontend. Starten gaat met één commando
  (`npm start`), daarna open je http://localhost:5174.

### Frontend (apps/web)

- De componenten volgen de huidige views: `Home`, `List`, `ItemForm`, `ChooseImport` en `Nav`.
  De CSS wordt letterlijk overgenomen.
- In het datamodel komt `currency: "EUR" | "NOK"` bij, met standaard EUR. `clean()` accepteert oude
  back-ups.
- Er komt een blok "Banken" onder "Gegevens", met de status per bank, de knoppen Koppelen en Opnieuw
  koppelen, en de knop "Bank bijwerken".
- Een NOK→EUR-koers kun je instellen bij "Gegevens".
- **Startgegevens:** de app start leeg. Je bestaande gegevens zet je over door in de oude html een
  back-up te downloaden en die in de nieuwe app terug te zetten. Bij een nieuwe origin begint
  localStorage leeg.

### CSV

- **Rabobank:** de huidige logica, ongewijzigd. Kolommen: `datum`, `bedrag`, `naam tegenpartij`,
  `omschrijving-1`.
- **SpareBank 1:** het formaat wordt herkend aan de hand van de kolomkoppen. Hiervoor is een
  voorbeeldbestand van de gebruiker nodig.

## Testen

- Vitest voor `core`: parseAmount, parseCsv, clean (inclusief oude back-ups), groepering en
  formaatherkenning.
- Servertests met een gemockte Enable Banking-API: JWT, normalisatie en de flow van callback naar
  sessie.
- Controle met de hand: de sandbox van Enable Banking, daarna een echte koppeling met je eigen
  rekeningen.

## Risico's en open punten

1. **Redirect-URL:** het moet nog blijken of Enable Banking `http://localhost` accepteert als
   redirect. Dit is de eerste stap van het plan. Lukt het niet, dan wordt de terugvaloptie een
   https-redirectpagina die de code terugstuurt naar localhost.
2. **Welke SpareBank 1-bank** de gebruiker heeft: dit wordt opgelost met een keuzelijst in de app.
3. **Een voorbeeld van een SpareBank 1-CSV** is nodig van de gebruiker. Zonder voorbeeld wordt deze
   stap uitgesteld.
4. De GitHub CLI (`gh`) is niet geïnstalleerd. Installeren gaat met winget, inloggen doet de
   gebruiker zelf (`gh auth login`).

## Keuzes van Claude (controleer deze)

- Express als serverframework, Vite als buildtool, Vitest voor tests, npm workspaces.
- Een privé GitHub-repo met de naam `budgetapp`, lokaal in `C:\Users\tijme\projects\budgetapp`.
- Transacties van de laatste 90 dagen per synchronisatie; de server bewaart geen transacties.
- De app start leeg, zonder de persoonlijke startgegevens uit de html.
