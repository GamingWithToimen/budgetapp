# Budgetapp

Maandbudget: vaste lasten tegenover inkomsten, in het Nederlands, Engels en Noors.
Bijwerken via een CSV-bestand van Rabobank, of via een bankkoppeling met Rabobank en SpareBank 1
(via Enable Banking).

*Monthly budget (fixed costs vs. income) in Dutch, English and Norwegian, updated from a Rabobank
CSV or a bank connection with Rabobank and SpareBank 1 through Enable Banking.*

## Starten

Nodig: [Node.js](https://nodejs.org) 22 of nieuwer.

```bash
npm install
npm run build
npm start
```

Open daarna **http://localhost:5174**. De app werkt ook zonder bankkoppeling: CSV-import en
back-ups werken altijd.

Ontwikkelen: `npm run dev` (app op http://localhost:5173) en in een tweede terminal
`npm run dev -w @budget/server`. Tests: `npm test`.

## Je gegevens overzetten uit de oude app

1. Open de oude `budgetapp.html` en klik op **Back-up downloaden**.
2. Open de nieuwe app en klik op **Back-up terugzetten**. Kies het bestand.

## Bankkoppeling instellen (Enable Banking)

Het koppelen van je eigen rekeningen is gratis.

1. Maak een account aan op https://enablebanking.com/cp.
2. Maak een **applicatie** aan:
   - Environment: begin met **Sandbox** om te testen, daarna **Production**.
   - Redirect URL: `http://localhost:5174/api/callback`
   - Bewaar de private key (`.pem`). Die krijg je maar één keer.
3. Zet het `.pem`-bestand in `apps/server/` en kopieer `apps/server/.env.example` naar
   `apps/server/.env`. Vul daarin het application id in bij `EB_APP_ID`.
4. Alleen voor productie: klik in het portaal bij je app op **Activate by linking accounts** en koppel
   je eigen rekening. De app staat daarna op "Restricted / Active". Je kunt dan alleen gegevens
   ophalen van de rekeningen die je zo hebt gekoppeld.
5. Herstart de app met `npm start`. Klik onder **Banken** op **Rabobank koppelen** (inloggen met
   Rabo Bankieren) of **SpareBank 1 koppelen** (inloggen met BankID).
6. Klik op **Bank bijwerken**. Vink in het scherm **Kies wat vast is** aan wat vaste lasten of
   inkomsten zijn.

De toestemming verloopt na maximaal 180 dagen. De app laat dan **Toestemming verlopen** zien. Klik
daarna op **Opnieuw koppelen**.

Weigert Enable Banking `http://localhost` als redirect-URL? Gebruik dan een andere URL die ze wel
accepteren, en zet die bij `EB_REDIRECT_URL` in `.env`.

## Privacy

- Je budget staat alleen in je browser (localStorage).
- De server draait alleen op deze pc (`127.0.0.1`). Hij bewaart alleen de koppelgegevens in
  `apps/server/data/sessions.json`, geen transacties.
- `.env`, `*.pem` en `apps/server/data/` staan in `.gitignore` en komen dus nooit in git.

## Opbouw

| Map | Wat |
|---|---|
| `packages/core` | Gedeelde logica: model, CSV, terugkerende posten (TypeScript) |
| `apps/web` | De app (React + TypeScript, Vite) |
| `apps/server` | Kleine server voor Enable Banking (Node.js + TypeScript, Express) |
| `docs/superpowers` | Ontwerp en stappenplan |
