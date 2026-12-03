# Changelog

## 0.4.0
- Nuova interfaccia in stile Apple: titoli grandi, barra in vetro, liste raggruppate, barra in basso con Casa · Cerca · Scadenze · Da fare; chiaro e scuro automatici.
- Pagina Casa con ricerca, domande suggerite (`domande:` in `casa.yaml`) e riquadri per scadenze, cose da fare, tour e documenti.
- La ricerca risponde alle domande («che dimensione ha l'isola?», «chi ha posato il parquet?»): mostra il dato in grande con la scheda da cui viene, e apre la scheda evidenziando il campo.
- Se la risposta non c'è lo dice, e permette di aggiungerla subito (Claude la integra e chiede conferma).
- Scadenze raggruppate (scadute, prossimi 3 mesi, più avanti) con «tra 4 mesi», «scaduta da 2 mesi».

## 0.3.1
- Prima versione pubblica.
- Pannello con sezioni e schede (impianti, finiture, stanze, arredi, lavori, pratiche), documenti PDF aperti dentro il pannello, foto con didascalie, scadenze e manutenzioni, ricerca.
- Tour 360° nel browser (Photo Sphere Viewer), con frecce tra le stanze.
- «Cosa manca» con tasto **Rispondi** (testo, foto, PDF) e pagina **Risposte e proposte** con Approva / Correggi / Scarta.
- Storico git dei contenuti in `/share/memoria_casa`.
- Dashboard nascosta `memoria-casa-ai` aggiornata in automatico per gli assistenti AI collegati a Home Assistant.
- Casa di esempio al primo avvio.
