# Inzichten

**Vraag (4 dec 2026):** "do all" op de voorgestelde uitbreidingen. Gekozen door de bouwer, te wijzigen door de eigenaar:

- **Dagbudget:** wat er over is gedeeld door de dagen van vandaag tot en met de dag vóór het salaris.
- **Waarschuwing:** oranje onder een eigen grens (standaard € 100, leeg = uit), rood onder nul.
- **Automatisch bijwerken:** alleen bij het openen, alleen als er al eens is opgehaald, en alleen als dat meer dan 6 uur
  geleden is. Banken staan maar een paar automatische ophaalacties per dag toe; een 429 heet "limit" en geeft een
  eigen melding, de laatste gegevens blijven staan.
- **Misschien vergeten vaste lasten:** dezelfde naam in ten minste twee maanden, elk bedrag binnen 10 % van de mediaan,
  niet in de lijst, niet genegeerd. Toevoegen maakt een regel per maand in categorie Abonnement.
- **Achteraf betalen:** Klarna, Afterpay/Riverty, in3 en Billink, per maand en de laatste 10. Wat er nog moet komen
  weet de bank niet; dat staat in de app van de aanbieder.
- **Na je salaris:** over bij het salaris + salaris − vaste lasten per maand − normale uitgaven per maand (alles behalve
  vaste lasten, sparen en eigen rekeningen in de opgehaalde dagen, omgerekend naar 30,44 dagen). Sparen kan = salaris −
  vaste lasten − normale uitgaven, niet onder nul.
- **Waar je geld heen gaat:** per kalendermaand, categorieën op naam van de winkel (packages/core/src/insights.ts), met
  het verschil met de maand ervoor. Standaard de laatste hele maand.
- **SpareBank 1:** bestond al; de eigenaar logt zelf in. Het saldo telt mee via de NOK-koers.
