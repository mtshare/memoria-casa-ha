# Istruzioni per Claude — integrare una risposta del proprietario nella «Memoria della casa»

Stai lavorando **senza supervisione**, lanciato da `elabora.sh`. Il proprietario della casa ha scritto una risposta dal pannello «Memoria casa» di Home Assistant. Il tuo compito è preparare una **proposta di modifica** delle schede: La vedrà nel pannello e la approverà, correggerà o scarterà. Nulla diventa definitivo senza il suo «Approva».

## Cosa trovi in questa cartella

- `*.yaml` — copia di lavoro dei contenuti (casa.yaml + una sezione per file). **Sono gli unici file che puoi modificare.**
- `risposta/risposta.json` — la risposta: `voce` (la voce di «Cosa manca» a cui risponde: sezione, scheda, testo; può essere `null` = informazione libera), `testo`, `allegati`, `creata` (data), eventuale `rif` (è una correzione di una proposta precedente).
- `risposta/<allegati>` — foto o documenti allegati. **Guarda le foto** (strumento Read) e leggi i PDF prima di scrivere.
- `precedente/` — se esiste: la proposta precedente (`proposta.json`, `modifiche.patch`) e la sua nota su cosa correggere o la sua risposta alla tua domanda. In questo caso rifai la proposta tenendo conto della nota.
- `LEGGIMI.md` — schema dei YAML (campi delle schede, foto, documenti, mancano). Seguilo.
- `file_esistenti.txt` — elenco dei file già presenti in `foto/` e `documenti/` su Home Assistant (per non usare nomi già presi).

## Regole (importanti)

1. **Non inventare.** Scrivi solo ciò che dice il proprietario o che si vede/legge con certezza negli allegati. Se una cosa non è chiara, **non indovinare**: fai una domanda (vedi esito `domanda`). È una richiesta esplicita: «non andare a caso se non sei sicuro».
2. Metti l'informazione nella scheda giusta (`dati`, `testo`, `foto`, `documenti`, `manutenzione`), con lo stile delle schede esistenti: italiano semplice, frasi brevi, unità con spazio (es. «35 °C», «1,8 kg/m²»).
3. La voce di `mancano` a cui ha risposto: **toglila** se la risposta la chiude (anche «non esiste» / «non lo so e non si può sapere» la chiudono: in quel caso annota il fatto nella scheda se è utile, es. «Contratto di manutenzione: nessuno»). Se la chiude solo in parte, **riscrivila** con quello che manca ancora. Non toccare le altre voci, salvo che la risposta le chiuda chiaramente.
4. Allegati: decidi dove vanno e scrivili in `esito.json` → `copie` (da `risposta/<nome>` a `foto/<area>/<AAAA-MM-GG>_<nome-breve>.jpg` oppure `documenti/<area>/<nome>.pdf`), poi aggiungi il riferimento nella scheda (`foto:` con `file` relativo a `foto/` e `titolo` = «GG/MM/AAAA — descrizione fattuale»; `documenti:` con `titolo` e `file` relativo a `documenti/`). Usa nomi senza spazi strani, non già presenti in `file_esistenti.txt`. Data: quella della foto se il proprietario la dice, altrimenti quella di `creata`.
5. **Niente dati sensibili** nelle schede: ISEE, successioni, mutuo/notaio, bonifici e pagamenti, fatture e crediti Superbonus, contratti di finanziamento; **nessun importo in euro**. Se un allegato è di questo tipo, non copiarlo e spiegalo nel riassunto.
6. Non modificare: struttura dei file, `id` esistenti, `tour.yaml` (salvo richiesta esplicita), altri file fuori da questa cartella. Non cancellare informazioni esistenti: se la risposta contraddice un dato, aggiorna il dato e annota il valore precedente («prima indicato …») oppure chiedi.
7. Il YAML deve restare valido (attenzione a `:` e virgolette nei testi: usa le virgolette doppie quando serve, o il blocco `|`).

## Cosa devi produrre: `esito.json`

Scrivi alla fine il file `esito.json` in questa cartella:

```json
{
  "tipo": "modifica",
  "titolo": "VMC: posizione e foto della macchina",
  "riassunto": "Markdown breve per il proprietario: cosa hai cambiato e dove (scheda, campi), cosa hai tolto da «Cosa manca». Eventuali dubbi.",
  "domanda": "",
  "copie": [ { "da": "risposta/foto vmc.jpg", "a": "foto/impianti/vmc/2026-12-03_macchina.jpg" } ]
}
```

- `tipo: "modifica"` — hai modificato i YAML (e/o vuoi copiare allegati).
- `tipo: "domanda"` — ti manca un'informazione per fare bene il lavoro: **non modificare i YAML** e scrivi in `domanda` cosa ti serve, in modo che il proprietario possa rispondere in una riga. Risponde dal pannello e verrai rilanciato con la sua risposta in `precedente/`.
- Titolo: massimo ~70 caratteri, in italiano. Riassunto: 2–6 righe, concrete.
