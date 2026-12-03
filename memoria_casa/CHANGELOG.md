# Changelog

## 0.5.0
- Nuova grafica da pannello d'archivio (non più da app): barra laterale con categorie e archivio, briciole, ricerca in alto, tabelle e titoli con grazie; chiaro e scuro.
- Panoramica: modello 3D interattivo della casa (file .glb, es. rilievo Polycam), scheda della casa con scala della classe energetica prima/dopo, categorie con foto di copertina, grafico della cronologia dei lavori per categoria, prossime scadenze, documentazione per categoria.
- Categorie con intestazione fotografica e schede a riquadri con foto; schede su due colonne (dati tecnici | foto e documenti).
- Nuove pagine: Cronologia lavori, Modello 3D (vista 3D, pianta, rotazione); grafico delle scadenze nel tempo.
- Campi facoltativi: `modello_3d` in casa.yaml, `copertina` nelle sezioni, `area` nella cronologia.

## 0.4.1
- Compatibilità con Safari/iOS meno recenti (niente «lookbehind» nelle espressioni regolari).
- Se il pannello non parte mostra l'errore invece di «Caricamento…»; la richiesta dello stato delle risposte ha un tempo massimo.
- File con numero di versione, per non usare copie vecchie in cache.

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
