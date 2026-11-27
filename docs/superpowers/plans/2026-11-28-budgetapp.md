# Budgetapp (React + TS, bankkoppeling) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `budgetapp.html` 1-op-1 nabouwen in React + TypeScript, in drie talen (NL, EN, NB). Vaste lasten en inkomsten worden bijgewerkt via CSV (Rabobank, SpareBank 1) of via Enable Banking (Rabobank, SpareBank 1).

**Architecture:** npm workspaces met drie pakketten:
- `packages/core`: pure logica, gedeeld door de andere twee.
- `apps/web`: Vite + React. Het budget staat in localStorage.
- `apps/server`: Express op 127.0.0.1. Alleen voor Enable Banking.

CSV en bank leveren allebei `Transaction[]`. `groupRecurring()` maakt daar `Candidate[]` van voor het scherm "Kies wat vast is".

**Tech Stack:** Node 26, TypeScript 5 (strict), React 19, Vite, Vitest, @testing-library/react, Express 5, jose (JWT RS256), tsx.

**Spec:** `docs/superpowers/specs/2026-11-28-budgetapp-design.md`

**Bron om na te bouwen:** `C:\Users\tijme\Downloads\budgetapp.html`. Kopieer CSS, teksten en gedrag daaruit. Neem de startgegevens (`start()`) **niet** over.

## Global Constraints

- localStorage-sleutel voor items: `maandbudget-v2`. Back-ups (JSON-array van items) uit de oude app moeten importeerbaar blijven.
- Frequenties exact: `m` "Per maand" ×1, `v` "Per 4 weken" ×13/12, `w` "Per week" ×52/12, `k` "Per kwartaal" ×1/3, `j` "Per jaar" ×1/12.
- Opgeslagen categoriewaarden blijven Nederlands: `Wonen | Verzekering | Abonnement | Vervoer | Overig`. Alleen de weergave wordt vertaald.
- Talen: `nl` (standaard), `en`, `nb`. Locale voor `Intl`: `nl-NL`, `en-GB`, `nb-NO`. De taalkeuze staat in localStorage `budget-lang`.
- Valuta: `EUR | NOK`, standaard `EUR`. Totalen in EUR. NOK→EUR-koers in localStorage `budget-nok-eur`.
- De server luistert alleen op `127.0.0.1:5174`. Geheimen staan in `apps/server/.env` (`EB_APP_ID`, `EB_KEY_PATH`). Sessies staan in `apps/server/data/sessions.json`. Alle drie in `.gitignore`, net als `*.pem`.
- Er komen geen persoonlijke gegevens of geheimen in git.
- CSS uit de bron-html letterlijk overnemen. Maximale breedte 560px, menu onderin met 4 knoppen.

## Review Focus

1. **Oude back-up zonder `currency`** krijgt bij terugzetten `EUR`, en de overige velden blijven intact. Getest in Task 1.
2. **Wisselen van taal** verandert opgeslagen categorieën niet. Een item met `cat:"Verzekering"` toont in het Engels "Insurance" en blijft `Verzekering` opslaan. Getest in Task 4.
3. **NOK-regels zonder geldige koers** (leeg, 0 of geen getal) geven geen `NaN` in het totaal. De regel telt niet mee en er verschijnt een waarschuwing. Getest in Task 1 (`totalEur`) en Task 5.
4. **Verlopen of ingetrokken toestemming:** `/api/sync` geeft voor die bank `{bank, error:"expired"}` en gaat door met de andere banken. De UI toont "Opnieuw koppelen" en crasht niet. Getest in Task 8 en Task 9.
5. **Rabobank-CSV in windows-1252, met BOM, met `+1.234,56`:** wordt correct gelezen. Een onbekend CSV-formaat geeft de melding en verder niets. Getest in Task 2.

---

### Task 1: Repo, workspace en core-model

**Files:**
- Create: `package.json` (workspaces `packages/*`, `apps/*`; scripts `test`, `dev`, `build`, `start`), `tsconfig.base.json` (strict), `.gitignore`, `README.md` (start-instructies in NL/EN), `.editorconfig`
- Create: `packages/core/package.json`, `packages/core/src/model.ts`, `packages/core/src/index.ts`
- Test: `packages/core/test/model.test.ts`

**Interfaces:**
- Produces (`@budget/core`):
  ```ts
  type ItemType = "cost" | "income";
  type Freq = "m" | "v" | "w" | "k" | "j";
  type Cat = "Wonen" | "Verzekering" | "Abonnement" | "Vervoer" | "Overig";
  type Currency = "EUR" | "NOK";
  interface Item { id: string; type: ItemType; name: string; amount: number | null; day: number | null; freq: Freq; cat: Cat; currency: Currency }
  const FREQ: Record<Freq, number>;           // maandfactor
  const CATS: readonly Cat[];
  function uid(): string;
  function clean(list: unknown): Item[];      // gooit Error bij ongeldig, zoals de bron
  function parseAmount(t: string): number;    // NaN bij ongeldig, gedrag als de bron
  function totalEur(items: Item[], type: ItemType, nokEur: number | null): { total: number; skippedNok: number };
  ```

- [ ] **Step 1: Repo aanmaken**
  `git init -b main` in `C:\Users\tijme\projects\budgetapp`. Schrijf `.gitignore`: `node_modules/`, `dist/`, `.env`, `*.pem`, `apps/server/data/`, `coverage/`. Installeer devDependencies in de root: `typescript vitest`.

- [ ] **Step 2: Failing tests schrijven**
  ```ts
  test("clean: oude back-up zonder currency krijgt EUR", () => {
    const [i] = clean([{ type:"cost", name:"Netflix", amount:9.99, day:9, freq:"m", cat:"Abonnement" }]);
    expect(i).toMatchObject({ name:"Netflix", amount:9.99, day:9, freq:"m", cat:"Abonnement", currency:"EUR" });
  });
  test("clean: onbekende freq/cat/day vallen terug", () => {
    const [i] = clean([{ type:"income", name:"x", amount:null, day:40, freq:"z", cat:"Foo", currency:"USD" }]);
    expect(i).toMatchObject({ amount:null, day:null, freq:"m", cat:"Overig", currency:"EUR" });
  });
  test("clean: gooit bij geen lijst / negatief bedrag", () => {
    expect(() => clean({})).toThrow(); expect(() => clean([{ type:"cost", name:"x", amount:-1 }])).toThrow();
  });
  test("parseAmount", () => {
    expect(parseAmount("€ 1.234,56")).toBe(1234.56); expect(parseAmount("12.5")).toBe(12.5);
    expect(parseAmount("12,345")).toBeNaN(); expect(parseAmount("abc")).toBeNaN();
  });
  test("totalEur: frequenties en NOK", () => {
    const it = (p: Partial<Item>): Item => ({ id:"a", type:"cost", name:"n", amount:100, day:null, freq:"m", cat:"Overig", currency:"EUR", ...p });
    expect(totalEur([it({ freq:"j", amount:120 }), it({ freq:"w", amount:12 })], "cost", null).total).toBeCloseTo(10 + 52);
    expect(totalEur([it({ currency:"NOK", amount:1000 })], "cost", 0.085)).toEqual({ total: 85, skippedNok: 0 });
    expect(totalEur([it({ currency:"NOK" }), it({})], "cost", null)).toEqual({ total: 100, skippedNok: 1 });
  });
  ```

- [ ] **Step 3: Draaien, moet falen**
  Run: `npx vitest run packages/core`. Verwacht: FAIL (module bestaat niet).

- [ ] **Step 4: `model.ts` implementeren**
  Port `clean`, `parseAmount` en `uid` uit de bron. `clean` voegt `currency` toe: `"NOK"` als de invoer `"NOK"` is, anders `"EUR"`. Bij `totalEur` telt een NOK-regel niet mee als `nokEur` geen eindig getal boven 0 is. Zo'n regel verhoogt `skippedNok`.

- [ ] **Step 5: Draaien, moet slagen**
  Run: `npx vitest run packages/core`. Verwacht: PASS.

- [ ] **Step 6: Commit**
  `git add -A && git commit -m "chore: workspace en core-model"`

- [ ] **Step 7: GitHub-repo aanmaken**
  Installeer de CLI: `winget install --id GitHub.cli -e`. De gebruiker logt in met `! gh auth login`. Maak de repo aan: `gh repo create budgetapp --private --source . --push`.
  Controleer: `gh repo view --json visibility` geeft `"PRIVATE"`.

### Task 2: CSV lezen (Rabobank + SpareBank 1)

**Files:**
- Create: `packages/core/src/csv.ts`
- Test: `packages/core/test/csv.test.ts`, `packages/core/test/fixtures/rabobank.csv` (verzonnen data)

**Interfaces:**
- Consumes: `parseAmount` (Task 1)
- Produces:
  ```ts
  interface Transaction { date: string /* YYYY-MM-DD */; amount: number /* <0 = uitgave */; currency: Currency; counterparty: string; description: string; source: "rabobank-csv" | "sparebank1-csv" | "bank" }
  function decodeCsv(buf: ArrayBuffer): string;     // utf-8 fatal, anders windows-1252; strip BOM
  function parseCsv(text: string): string[][];      // port van de bron, separator ; of , autodetect
  function csvToTransactions(text: string): Transaction[] | null;   // null = onbekend formaat
  ```

- [ ] **Step 1: Failing tests schrijven**
  ```ts
  test("rabobank: kolommen herkend, teken en bedrag", () => {
    const csv = '"Datum","Bedrag","Naam tegenpartij","Omschrijving-1","Munt"\n"2026-10-25","-50,25","Verzekeraar","polis",EUR\n"2026-10-19","+2.500,50","Werkgever","",EUR';
    expect(csvToTransactions(csv)).toEqual([
      { date:"2026-10-25", amount:-50.25, currency:"EUR", counterparty:"Verzekeraar", description:"polis", source:"rabobank-csv" },
      { date:"2026-10-19", amount:2500.5, currency:"EUR", counterparty:"Werkgever", description:"", source:"rabobank-csv" }]);
  });
  test("rabobank: lege tegenpartij valt terug op omschrijving-1", () => { /* counterparty === omschrijving */ });
  test("decodeCsv: windows-1252 en BOM", () => {
    expect(decodeCsv(new Uint8Array([0x45,0x80]).buffer)).toBe("E€");
    expect(decodeCsv(new TextEncoder().encode("\uFEFFa;b").buffer)).toBe("a;b");
  });
  test("onbekend formaat geeft null", () => { expect(csvToTransactions("foo,bar\n1,2")).toBeNull(); });
  test("parseCsv: quotes met \"\" en ; als scheiding", () => {
    expect(parseCsv('a;"b""c";d\n1;2;3')).toEqual([["a",'b"c',"d"],["1","2","3"]]);
  });
  ```

- [ ] **Step 2: Draaien, moet falen**
  Run: `npx vitest run packages/core/test/csv.test.ts`. Verwacht: FAIL.

- [ ] **Step 3: `csv.ts` implementeren**
  Port `parseCsv` uit de bron. Herken de bank aan de kolomkoppen, met lowercase en trim:
  - Rabobank: `datum`, `bedrag`, `naam tegenpartij`. Neem `munt` als die er is, anders EUR.
  - SpareBank 1: alleen toevoegen als de gebruiker een voorbeeldbestand heeft gegeven. Maak de fixture dan geanonimiseerd na en voeg de test toe. Zonder voorbeeld laat je een `// TODO(sparebank1-csv): voorbeeld nodig` staan en geeft het formaat `null`.

- [ ] **Step 4: Draaien, moet slagen.** Daarna commit: `feat(core): csv naar transacties`.

### Task 3: Terugkerende posten groeperen en overnemen

**Files:**
- Create: `packages/core/src/recurring.ts`
- Test: `packages/core/test/recurring.test.ts`

**Interfaces:**
- Consumes: `Transaction`, `Item`, `uid` (Task 1 en 2)
- Produces:
  ```ts
  interface Candidate { type: ItemType; name: string; amount: number; currency: Currency; date: string; count: number }
  function groupRecurring(tx: Transaction[]): Candidate[];
  // key = type|name.toLowerCase(); bedrag en datum van de laatste; sortering count desc, dan naam (localeCompare)
  interface Pick { candidate: Candidate; targetId: string | null }   // null = nieuwe regel
  function applyPicks(items: Item[], picks: Pick[]): Item[];
  // bestaand: amount, day (= Number(date.slice(8,10))) en currency bijwerken. nieuw: freq "m", cat "Overig".
  function suggestTarget(items: Item[], c: Candidate): string | null; // zelfde type + naam (hoofdletterongevoelig)
  ```

- [ ] **Step 1: Failing tests schrijven**
  ```ts
  test("groupRecurring: telt, neemt laatste, sorteert", () => {
    const t = (date: string, amount: number, counterparty: string): Transaction => ({ date, amount, currency:"EUR", counterparty, description:"", source:"bank" });
    expect(groupRecurring([t("2026-09-09",-9.99,"Netflix"), t("2026-10-09",-10.99,"NETFLIX"), t("2026-10-25",-50.25,"Verzekeraar")]))
      .toEqual([{ type:"cost", name:"NETFLIX", amount:10.99, currency:"EUR", date:"2026-10-09", count:2 },
                { type:"cost", name:"Verzekeraar", amount:50.25, currency:"EUR", date:"2026-10-25", count:1 }]);
  });
  test("groupRecurring: bedrag 0 en lege naam overgeslagen", () => { /* → [] */ });
  test("applyPicks: bijwerken en nieuw", () => {
    // bestaand item krijgt amount, day=9, currency; nieuwe pick → freq "m", cat "Overig"; input-array niet gemuteerd
  });
  ```

- [ ] **Step 2: Draaien, moet falen. Step 3: implementeren. Step 4: draaien, moet slagen.**
  `applyPicks` is puur en geeft een nieuwe array terug. De bron muteerde de items; dat doen we niet meer.

- [ ] **Step 5: Commit** `feat(core): terugkerende posten`

### Task 4: Web-basis met i18n, opslag en stijl

**Files:**
- Create: `apps/web/` (Vite React-TS), `apps/web/src/styles.css` (letterlijk uit de bron), `apps/web/src/i18n/{nl,en,nb}.ts`, `apps/web/src/i18n/index.tsx`, `apps/web/src/store.ts`
- Test: `apps/web/test/i18n.test.tsx`, `apps/web/test/store.test.ts`

**Interfaces:**
- Consumes: `clean`, `Item`, `Cat`, `Freq` (`@budget/core`)
- Produces:
  ```ts
  type Lang = "nl" | "en" | "nb";
  type Messages = typeof nl;                         // nl.ts is de bron van de sleutels; en en nb: `satisfies Messages`
  function I18nProvider(props: { children: ReactNode }): JSX.Element;
  function useI18n(): { lang: Lang; setLang(l: Lang): void; t: Messages; money(n: number, c?: Currency): string; catLabel(c: Cat): string; freqLabel(f: Freq): string };
  function useBudget(): { items: Item[]; setItems(next: Item[]): void; notice: string | null; nokEur: number | null; setNokEur(n: number | null): void };
  ```
  `nl.ts` bevat alle teksten uit de bron letterlijk, bijvoorbeeld "Over na vaste lasten" en "Kies wat vast is". Voor `en` en `nb` vertaal je zelf. Noors in bokmål, bijvoorbeeld "Igjen etter faste utgifter" en "Faste utgifter". De taal begint als de opgeslagen `budget-lang`, anders `navigator.language` als die begint met `en`/`nb`/`no`, anders `nl`.

- [ ] **Step 1: Scaffold**
  `npm create vite@latest apps/web -- --template react-ts`. Voeg `@budget/core` toe als workspace-dependency, plus de devDependencies `@testing-library/react jsdom`. Zet de Vitest-omgeving op `jsdom`. Zet een Vite-proxy van `/api` naar `http://127.0.0.1:5174`.

- [ ] **Step 2: Failing tests schrijven**
  ```ts
  test("catLabel vertaalt, opslagwaarde blijft NL", () => { /* render met lang en → catLabel("Verzekering") === "Insurance" */ });
  test("money volgt de taal", () => { /* nl: "€ 9,99"; nb: bevat "9,99" en "€"; en: "€9.99" */ });
  test("alle talen hebben dezelfde sleutels", () => { expect(Object.keys(en).sort()).toEqual(Object.keys(nl).sort()); /* idem nb */ });
  test("useBudget: corrupte opslag → lege lijst + notice", () => { localStorage.setItem("maandbudget-v2","{x"); /* items [] , notice gezet */ });
  test("useBudget: opslaan schrijft maandbudget-v2", () => { /* setItems → JSON in localStorage */ });
  ```

- [ ] **Step 3: Draaien, moet falen. Step 4: implementeren. Step 5: draaien, moet slagen.**
  `useBudget` start met een lege lijst als er niets is opgeslagen. Er komen geen startgegevens in.

- [ ] **Step 6: Commit** `feat(web): basis, i18n en opslag`

### Task 5: Schermen (Overzicht, Lijst, Formulier, Menu, Taalkeuze)

**Files:**
- Create: `apps/web/src/App.tsx` (view-state: `{view:"home"}|{view:"list",type}|{view:"form",item?,from,type?}|{view:"choose",candidates}`), `apps/web/src/views/{Home,List,ItemForm}.tsx`, `apps/web/src/components/{Nav,Row,LangSwitch}.tsx`
- Test: `apps/web/test/views.test.tsx`

**Interfaces:**
- Consumes: `useI18n`, `useBudget` (Task 4); `totalEur`, `parseAmount`, `uid` (Task 1)
- Produces: `App` (default export). `Home` krijgt de props `onImportCsv(file: File)`, `onBackupDownload()` en `onBackupRestore(file: File)`. Die worden aangesloten in Task 6. Banken worden in Task 9 als slot `banks?: ReactNode` toegevoegd.

- [ ] **Step 1: Failing tests schrijven**
  ```ts
  test("home: over = inkomsten − lasten", () => { /* items income 100, cost 30 → tekst "€ 70,00" */ });
  test("home: zonder inkomen '€ –' en 'Vul eerst je inkomen in'", () => {});
  test("home: telt ontbrekende bedragen", () => { /* 2 items amount null → "Nog 2 bedragen in te vullen..." */ });
  test("home: NOK zonder koers toont waarschuwing", () => { /* nok-item, nokEur null → waarschuwingstekst */ });
  test("form: validatie", () => { /* leeg naam → "Vul een omschrijving in."; "12,345" → bedragfout; dag 40 → dagfout */ });
  test("form: toevoegen, wijzigen, verwijderen", () => { /* verwijderen vraagt confirm (mock window.confirm) */ });
  test("nav: aria-current op actieve knop", () => {});
  test("lijst gesorteerd op dag, zonder dag achteraan", () => {});
  ```

- [ ] **Step 2: Draaien, moet falen. Step 3: implementeren. Step 4: draaien, moet slagen.**
  Neem markup en classes (`hero`, `two`, `card`, `row`, `primary`, `danger`, `warn`, `muted`) 1-op-1 over uit de bron. In het formulier komt een extra veld "Valuta" (EUR/NOK). De taalkeuze komt als `<select>` onder "Gegevens".

- [ ] **Step 5: Handmatig vergelijken**
  Run: `npm run dev -w apps/web`. Open de app naast de bron-html, allebei op 390px breed. Zet in beide dezelfde back-up terug. Ze moeten er hetzelfde uitzien.

- [ ] **Step 6: Commit** `feat(web): schermen`

### Task 6: Back-up, CSV-import en "Kies wat vast is"

**Files:**
- Create: `apps/web/src/views/ChooseImport.tsx`, `apps/web/src/backup.ts`
- Modify: `apps/web/src/App.tsx`
- Test: `apps/web/test/import.test.tsx`

**Interfaces:**
- Consumes: `decodeCsv`, `csvToTransactions` (Task 2); `groupRecurring`, `applyPicks`, `suggestTarget` (Task 3)
- Produces: `ChooseImport(props: { candidates: Candidate[]; onDone(n: number): void; onCancel(): void })`. Dit scherm wordt hergebruikt door Task 9. `downloadBackup(items: Item[]): void` maakt het bestand `budget-backup-YYYY-MM-DD.json`. `readBackup(file: File): Promise<Item[]>` gebruikt `clean`.

- [ ] **Step 1: Failing tests schrijven**
  ```ts
  test("csv onbekend → melding 'Dit bestand herken ik niet...' en terug naar home", () => {});
  test("choose: alleen aangevinkt wordt overgenomen; dropdown standaard op naam-match", () => {});
  test("na overnemen: notice 'N regel(s) overgenomen...'", () => {});
  test("restore: bevestigen vervangt items; ongeldig bestand → 'Dit is geen geldig back-upbestand.'", () => {});
  ```

- [ ] **Step 2: Draaien, moet falen. Step 3: implementeren. Step 4: draaien, moet slagen.** Commit: `feat(web): back-up en csv-import`

### Task 7: Enable Banking-client (server)

**Files:**
- Create: `apps/server/package.json` (deps `express jose dotenv`; dev `tsx`), `apps/server/src/eb.ts`, `apps/server/src/normalize.ts`, `apps/server/.env.example`
- Test: `apps/server/test/eb.test.ts`, `apps/server/test/normalize.test.ts`

**Interfaces:**
- Consumes: `Transaction` (`@budget/core`)
- Produces:
  ```ts
  function makeJwt(appId: string, privateKeyPem: string, now?: number): Promise<string>;
  // header { typ:"JWT", alg:"RS256", kid: appId }; payload { iss:"enablebanking.com", aud:"api.enablebanking.com", iat, exp: iat+3600 }
  interface EbClient {
    listAspsps(country: string): Promise<{ name: string; country: string; maxConsentDays: number }[]>;   // GET /aspsps?country=
    startAuth(a: { name: string; country: string }, redirectUrl: string, state: string, validUntil: Date): Promise<string>; // POST /auth → url
    createSession(code: string): Promise<{ sessionId: string; accountIds: string[]; validUntil: string }>; // POST /sessions
    transactions(accountId: string, dateFrom: string): Promise<unknown[]>;   // GET /accounts/{id}/transactions, volgt continuation_key
  }
  function createEbClient(opts: { appId: string; keyPem: string; fetch?: typeof fetch; base?: string /* https://api.enablebanking.com */ }): EbClient;
  class EbError extends Error { status: number }
  function normalizeTx(raw: any): Transaction | null;
  ```

- [ ] **Step 1: Failing tests schrijven**
  ```ts
  test("makeJwt is verifieerbaar met de public key en heeft kid/iss/aud", async () => { /* genereer keypair met jose.generateKeyPair */ });
  test("transactions volgt continuation_key", async () => { /* mock fetch: 2 pagina's → 3 tx totaal; 2e call bevat continuation_key */ });
  test("http 401/403 → EbError met status", async () => {});
  test("normalizeTx DBIT", () => {
    expect(normalizeTx({ booking_date:"2026-10-25", credit_debit_indicator:"DBIT", transaction_amount:{ amount:"50.25", currency:"EUR" }, creditor:{ name:"Verzekeraar" }, remittance_information:["polis"] }))
      .toEqual({ date:"2026-10-25", amount:-50.25, currency:"EUR", counterparty:"Verzekeraar", description:"polis", source:"bank" });
  });
  test("normalizeTx CRDT gebruikt debtor; geen naam → remittance; geen datum → value_date", () => {});
  test("normalizeTx andere valuta dan EUR/NOK → null", () => {});
  ```

- [ ] **Step 2: Draaien, moet falen. Step 3: implementeren. Step 4: draaien, moet slagen.**
  Verifieer veldnamen en endpoints eerst tegen https://enablebanking.com/docs/api/reference/. Wijkt de documentatie af, dan volg je de documentatie en pas je de tests aan.

- [ ] **Step 5: Commit** `feat(server): enable banking client`

### Task 8: Server-endpoints, sessie-opslag en het testen van de redirect

**Files:**
- Create: `apps/server/src/app.ts` (`createApp(deps): Express`), `apps/server/src/store.ts`, `apps/server/src/index.ts`
- Test: `apps/server/test/app.test.ts`

**Interfaces:**
- Consumes: `EbClient`, `normalizeTx` (Task 7)
- Produces (HTTP; de web-app gebruikt dit in Task 9):
  ```
  GET  /api/banks                → { banks: { key: string; name: string; country: "NL"|"NO"; validUntil: string; accounts: number }[] }
  GET  /api/aspsps?country=NO    → { aspsps: { name; country }[] }   (alleen naam bevat "SpareBank 1" bij NO)
  POST /api/connect {name,country} → { url }
  GET  /api/callback?code&state  → 302 naar "/?connected=<name>"  |  302 "/?connectError=1"
  DELETE /api/banks/:key         → 204
  POST /api/sync                 → { transactions: Transaction[]; errors: { bank: string; error: "expired" | "failed" }[] }
  ```
  Store: `loadSessions(path): Session[]`, `saveSessions(path, s: Session[]): void`. Hierbij is `Session = { key; name; country; sessionId; accountIds; validUntil }` en `key = country + ":" + name`. Opnieuw koppelen vervangt de sessie met dezelfde key.

- [ ] **Step 1: Failing tests schrijven** (supertest, gemockte `EbClient`)
  ```ts
  test("callback: onbekende state → connectError, geen sessie", () => {});
  test("callback: geldige state → sessie opgeslagen, 302 ?connected=", () => {});
  test("sync: verlopen bank (validUntil in verleden of EbError 401) → errors[expired], andere bank levert wel tx", () => {});
  test("sync: date_from = vandaag − 90 dagen", () => {});
  test("app luistert niet op 0.0.0.0", () => { /* index.ts: listen(5174, "127.0.0.1") — check via exported config */ });
  ```

- [ ] **Step 2: Draaien, moet falen. Step 3: implementeren. Step 4: draaien, moet slagen.**
  Bewaar `state` in het geheugen (Map state→{name,country}, met een TTL van 15 minuten). `index.ts` serveert in productie `apps/web/dist` en draait anders alleen de API.

- [ ] **Step 5: Handmatig testen (de gebruiker doet mee)**
  1. De gebruiker maakt een account aan op https://enablebanking.com/cp. Maak een **sandbox**-app met redirect-URL `http://localhost:5174/api/callback` en download de `.pem`. Zet beide in `apps/server/.env`.
  2. Wordt `http://localhost` geweigerd als redirect, probeer dan `https://localhost:5174/api/callback`. Laat Express daarvoor https serveren met een self-signed cert (`EB_HTTPS=1`). Noteer welke variant werkt in de README.
  3. Koppel de Rabobank-sandbox en draai `curl -X POST http://127.0.0.1:5174/api/sync`. Verwacht: JSON met `transactions`.

- [ ] **Step 6: Commit** `feat(server): endpoints en sessies`

### Task 9: Banken-blok in de app en NOK-koers

**Files:**
- Create: `apps/web/src/components/Banks.tsx`, `apps/web/src/api.ts`
- Modify: `apps/web/src/views/Home.tsx` (slot `banks`, koersveld), `apps/web/src/App.tsx`
- Test: `apps/web/test/banks.test.tsx`

**Interfaces:**
- Consumes: de endpoints uit Task 8; `groupRecurring` (Task 3); `ChooseImport` (Task 6)
- Produces: `api.ts` met `getBanks()`, `getAspsps(country)`, `connect(name, country)` (zet `location.href`), `disconnect(key)` en `sync()`. De types komen overeen met Task 8.

- [ ] **Step 1: Failing tests schrijven** (fetch gemockt)
  ```ts
  test("toont per bank status en 'geldig tot' in taal-locale", () => {});
  test("server niet bereikbaar → blok toont 'Bankkoppeling niet beschikbaar', rest van app werkt", () => {});
  test("Bank bijwerken → ChooseImport met gegroepeerde kandidaten", () => {});
  test("sync met errors[expired] → melding + knop 'Opnieuw koppelen' bij die bank", () => {});
  test("SpareBank 1 koppelen: keuzelijst uit /api/aspsps", () => {});
  test("?connected= in URL → melding en URL opgeschoond", () => {});
  test("NOK-koers: '0,085' opgeslagen als 0.085; ongeldig → foutmelding", () => {});
  ```

- [ ] **Step 2: Draaien, moet falen. Step 3: implementeren. Step 4: draaien, moet slagen.**
  Rabobank koppelt direct met `{name:"Rabobank", country:"NL"}`. Alle teksten komen in de drie taalbestanden.

- [ ] **Step 5: Commit** `feat(web): bankkoppeling`

### Task 10: Productie-start en echte koppeling

**Files:**
- Modify: `package.json` (`build` bouwt web en server; `start` = `node apps/server/dist/index.js`), `README.md`

- [ ] **Step 1: Bouwen en starten**
  Run: `npm run build && npm start`. Open http://localhost:5174. Verwacht: de app laadt en het Banken-blok toont "geen koppelingen".

- [ ] **Step 2: Productie-app (de gebruiker doet mee)**
  In het Enable Banking-portaal maakt de gebruiker een productie-app. Daarin koppelt de gebruiker een Rabobank-rekening (Rabo Bankieren) en eventueel een SpareBank 1-rekening (BankID). De app moet daarna "Restricted / Active" tonen. Zet de productie-`.env` klaar.

- [ ] **Step 3: Echte synchronisatie**
  Klik op "Bank bijwerken". Verwacht: bekende vaste lasten (bijvoorbeeld Netflix en de zorgpremie) staan in "Kies wat vast is", met de dropdown al op de bestaande regel.

- [ ] **Step 4: Gegevens overzetten**
  In de oude html klik je op "Back-up downloaden", in de nieuwe app op "Back-up terugzetten". Verwacht: alle regels staan erin, met valuta EUR.

- [ ] **Step 5: Controleren op lekken, daarna commit en push**
  Run: `git ls-files | grep -Ei "\.env$|\.pem$|sessions\.json"`. Verwacht: geen uitvoer.
  Run: `git grep -n "<werkgever>\|<kenteken>" (vul je eigen werkgever en kenteken in)`. Verwacht: geen uitvoer.
  Daarna: `git commit -am "chore: productie-start" && git push`.
