# Strumenti sul computer — schema dei contenuti e flusso di lavoro

I contenuti della «Memoria della casa» stanno su Home Assistant in `/share/memoria_casa/` (gli **originali**, con storico git dei file YAML). Si possono modificare in tre modi:

1. **Dal pannello**: «Cosa manca → Rispondi» o «Aggiungi un'informazione». Le risposte restano in attesa finché qualcuno (tu, o l'elaborazione automatica con Claude Code) le integra.
2. **Direttamente su HA** con l'add-on File editor / Studio Code Server / Samba: modifichi `/share/memoria_casa/*.yaml`. Dopo, per registrare la modifica nello storico: `cd /share/memoria_casa && git add -A && git commit -m "cosa ho cambiato"` (dal terminale SSH).
3. **Dal computer** con questi script: `./scarica.sh` → modifichi `contenuti/` → `./pubblica.sh "messaggio"`.

## Schema di una sezione

Campi facoltativi per il pannello:
- in `casa.yaml`: `modello_3d:` con `file` (un .glb in contenuti, es. un rilievo Polycam/RoomPlan), `titolo`, `note` → vista 3D nella Panoramica e pagina «Modello 3D»; `domande:` → suggerimenti di ricerca.
- in una sezione: `copertina:` (foto relativa a `foto/`) per l'immagine della categoria; senza, si usa la prima foto delle schede.
- nella `cronologia`: `area:` = id della sezione a cui appartiene il lavoro (es. `impianti`), per il grafico «Cronologia dei lavori» diviso per categoria.

In `casa.yaml` si può aggiungere `domande:` (lista di frasi brevi, es. «Misure dell'isola», «Chi ha posato il parquet?»): compaiono come suggerimenti sotto la ricerca. La ricerca capisce domande in italiano: cerca le parole chiave nei `dati`, nel `testo`, nelle manutenzioni e nelle ditte, e riconosce domande di misura («dimensione», «quanto è lunga»), di persone («chi ha posato») e di date («quando»). Perché una risposta si trovi bene, scrivi i dati con l'unità di misura («2,20 × 1,00 m») e con etichette chiare («Isola», «Spessore»).

Ogni sezione è un file YAML elencato in `casa.yaml` (`sezioni:`), con `titolo`, `icona`, `colore`, `descrizione` e una lista `schede`. Una scheda può avere:

```yaml
  - id: pdc                      # unico nella sezione, usato nell'indirizzo
    titolo: Pompa di calore
    sottotitolo: ...
    icona: "🔥"
    dove: / quando: / chi:       # testo libero
    dati:                        # coppie etichetta: valore (l'ordine resta quello scritto)
      Modello: ...
    testo: |                     # Markdown
      ...
    foto:                        # file in foto/
      - file: impianti/targhetta.jpg
        titolo: 12/03/2024 — Targhetta dell'unità esterna
    documenti:                   # file in documenti/ (i PDF si aprono dentro il pannello)
      - titolo: Manuale
        file: impianti/manuale.pdf
    link:                        # dashboard di HA collegate
      - titolo: Dashboard riscaldamento
        url: /dashboard-riscaldamento
    manutenzione:                # finisce nella pagina Scadenze
      - cosa: Controllo F-gas
        frequenza: ogni 12 mesi  # "ogni N mesi/anni" + ultima → calcola la prossima
        ultima: 2025-03-14
        prossima: 2026-03        # facoltativa, vince sul calcolo
        note: ...
    mancano:                     # finisce in «Cosa manca», con il tasto Rispondi
      - ...
```

Una sezione può avere anche `cronologia` (lista di `data`, `ditta`, `lavoro`), `ditte` (`nome`, `referente`, `cosa`, `contatti`) e `mancano` a livello di sezione.

**Tour 360° (facoltativo)**: in `casa.yaml` aggiungi `tour: tour.yaml`. Il file elenca `fasi` (id, titolo, data, descrizione) e per ciascuna `scene` (`id`, `titolo`, `link` facoltativi con `scena`, `yaw`, `pitch`, `titolo` per le frecce tra le stanze). Le foto equirettangolari vanno in `tour/<fase>/<scena>.jpg` e le miniature in `tour/mini/<fase>_<scena>.jpg`. I gradi `yaw`/`pitch` di una porta si leggono nel tour con il tasto «📍 Posizione».

Le date si scrivono `AAAA-MM-GG` (o `AAAA-MM`). I nomi dei file conviene tenerli senza caratteri strani.

## Script

| Script | Cosa fa |
|---|---|
| `config.sh` | Copia di `config.esempio.sh`: host SSH di Home Assistant e cartella dei contenuti |
| `scarica.sh` | Scarica i contenuti da HA in `contenuti/` (da fare **prima** di modificare) |
| `pubblica.sh` | Controlla (`verifica.js`), carica su HA, registra nello storico. Si rifiuta se su HA nel frattempo è cambiato qualcosa |
| `verifica.js` | YAML validi, id doppi, documenti citati ma mancanti (`-v` elenca i file non collegati) |
| `mancano.js` | Scrive `MANCANO.md` con tutte le voci di «Cosa manca» |
| `server.py` | Prova del pannello in locale: `python3 server.py addon/memoria_casa/app contenuti` → http://127.0.0.1:8765 |
| `elabora/` | Elaborazione automatica delle risposte con Claude Code (vedi README) |

Servono `node`, `python3`, `rsync`, `ssh` e, per l'elaborazione automatica, `git` e [Claude Code](https://claude.com/claude-code).

## Cosa non mettere

Il pannello è privato (solo amministratori di HA), ma i contenuti finiscono nei backup e, per l'elaborazione automatica, le risposte passano da Claude. Meglio tenere fuori documenti molto sensibili (ISEE, mutui, estratti conto, pagamenti) e importi.
