# TASK-402 — Il video dell'anno, con le attività di Apple Salute e Strava

**Stato**: In corso · codice e test pronti il 2026-12-27; mancano il sì
dell'utente sui testi e la prova sull'iPhone
**Fase**: 4 · **Branch**: `claude/loving-curie-wwy5r1` · **ADR**: ADR-0336
**Numeri**: presi senza coordinatore (nessuna sessione raggiungibile): 399–401
e ADR-0333–0335 sono già citati nei branch. Se 402 o 0336 sono presi, il
Coordinatore li cambia.
**Migrazione**: nessuna · **Server**: nessun cambio · **Dipendenze**: nessuna
**Build nativa**: sì, solo per il testo del permesso di Apple Salute

## Obiettivo

Da «Profile» → «Your year» si esporta un video di 36 s, targato MuW, con
tutte le attività di un anno, da pubblicare su Instagram.

## La richiesta dell'utente (2026-12-27)

«Fai una sezione che ti fa questi video da pubblicare targati MuW su
Instagram dell anno santo ti l'animazione con le mappe del video così
proprio dentro MuW», con la registrazione di un Reel di riepilogo del 2026.
Letto come «dell'anno passato»: è quello che fa il Reel. Poi: «Fai che puoi
caricare le attività dell anno di Strava fitness apple salute...».

## Contesto da leggere

- `DECISIONS.md` ADR-0336, ADR-0254 e ADR-0262 (il video della corsa)
- `IMPORTAZIONI.md` §3, §7, §8 e §10

## Cosa si vede

| Secondi | Parte |
|---|---|
| 0–10 | i 12 mesi: ogni attività disegna la sua linea nel cerchio del mese, i km salgono |
| 10–17,6 | le linee volano su un globo che gira; la più lunga si disegna in giallo |
| 17,6–21 | i primi tre sport e gli allenamenti senza distanza |
| 21–24 | i mesi a barre, il migliore in giallo |
| 24–28 | i giorni a raggi, i giorni attivi |
| 28–31,6 | i record dell'anno |
| 31,6–36 | i totali |

## Criteri di accettazione

- [x] «Your year» apre le attività dell'anno dell'account; si sceglie fra
      quest'anno e l'altro (a gennaio si apre su quello appena finito).
- [x] Apple Salute: gli allenamenti dell'anno con la traccia, solo dopo il
      tocco su «Add».
- [x] L'archivio `.zip` di Strava e i file GPX, TCX, FIT, anche `.gz`: si
      aprono solo i file delle attività, a pezzi, senza caricare le foto.
- [x] La stessa attività da più fonti conta una volta.
- [x] Le attività aggiunte restano in memoria: niente disco, niente rete.
- [x] 1080 × 1920, 30 al secondo, 36 s; nessuna mappa né nome di luogo; il
      primo fotogramma ha già marchio, nome e mesi (è la copertina).
- [x] 6, 330 e 1.800 attività disegnate dalla pagina vera in Chromium.
- [ ] Testi dell'app, della Privacy e del permesso approvati dall'utente.
- [ ] Provato sull'iPhone: tempo di esportazione, Instagram, Apple Salute con
      un anno vero, un archivio vero di Strava.

## File toccati

```
apps/mobile/src/year/**                                   (nuovi)
apps/mobile/src/share/yearDrawings.ts                     (nuovo)
apps/mobile/src/share/{videoPage,videoScene,m4a}.ts, RunVideo.tsx
apps/mobile/src/share/{videoPage,m4a}.test.ts
apps/mobile/src/profile/ProfileHome.tsx, ProfileHome.test.tsx
apps/mobile/src/screens/ProfileScreen.tsx
apps/mobile/src/health/appleHealth.ts, nativeConfig.test.ts
apps/mobile/src/about/content/*.ts, about/*.test.ts*
apps/mobile/src/i18n/{it,es,fr,de}.ts
apps/mobile/app.json, apps/mobile/locales/*.json
site/privacy/**, site/tests/privacy.test.mjs
apps/mobile/src/contest/themedContest.test.tsx            (solo la data, sotto)
docs/{STATUS,DECISIONS,INDEX,IMPORTAZIONI,UI}.md, docs/tasks/TASK-402.md
```

`themedContest.test.tsx` era rosso anche su `main`: leggeva l'orologio vero e
il concorso delle fixture è finito il 15 novembre 2026. Ora la data è fissa;
senza, nessuna PR può essere verde.

## Fuori scope

- **Il collegamento diretto a Strava**: vuole prima lo studio di
  `IMPORTAZIONI.md` §8 e un cambio del server.
- Salvare in «My activities» le attività aggiunte: è `AddPastActivity`.
- Health Connect (Android), il dislivello (l'elenco dell'API non lo dà), uno
  stile chiaro, un'anteprima del video nell'app.

## Esito

*(si compila dopo la prova sull'iPhone)*
