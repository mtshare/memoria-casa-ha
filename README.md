# Memoria della casa — add-on per Home Assistant

Un pannello dentro Home Assistant con **tutto quello che serve sapere sulla casa**: impianti, materiali e finiture, stanze e disegni, arredi ed elettrodomestici, lavori e ditte, pratiche, documenti (PDF aperti nel pannello), foto, scadenze e manutenzioni e un tour 360° del cantiere.

Le informazioni che mancano sono elencate in **«Cosa manca»**: rispondi dal telefono, anche con una foto o un PDF. Se vuoi, **Claude Code** sul tuo computer legge le risposte e prepara le modifiche alle schede; tu le **approvi** nel pannello.

<p>
<img src="docs/home.png" width="250" alt="Pagina iniziale">
<img src="docs/scheda.png" width="250" alt="Una scheda">
<img src="docs/mancano.png" width="250" alt="Cosa manca">
</p>

- **Privato**: si apre solo dalla barra laterale di HA (Ingress), riservato agli amministratori, nessuna porta aperta. Non usa servizi esterni.
- **Nei backup**: i contenuti stanno in `/share/memoria_casa/` e finiscono nei backup di Home Assistant.
- **Storico**: ogni modifica ai file YAML viene registrata con git e si può annullare.
- **Per gli assistenti AI**: l'add-on tiene aggiornata una dashboard nascosta (`memoria-casa-ai`) con il testo di tutte le schede. Un assistente collegato a Home Assistant, per esempio Claude con l'MCP di HA, può così rispondere a domande come «quando va fatto il controllo della caldaia?».

## Installazione

1. In Home Assistant: **Impostazioni → Componenti aggiuntivi → Store dei componenti aggiuntivi → ⋮ → Repository**, aggiungi
   `https://github.com/mtshare/memoria-casa-ha`
2. Installa **Memoria della casa**. La prima installazione richiede qualche minuto, perché l'immagine viene costruita sul tuo HA. Poi avvialo.
3. Nella barra laterale compare **Memoria casa** con una **casa di esempio**: sostituiscila con la tua (vedi sotto).

Funziona su Home Assistant OS e Supervised (aarch64 e amd64).

## Scrivere i contenuti

Ogni sezione è un file YAML in `/share/memoria_casa/`. Lo schema è spiegato in [`strumenti/LEGGIMI.md`](strumenti/LEGGIMI.md). Puoi lavorare in tre modi:

- **Dal pannello**: «Cosa manca → Rispondi» e «Aggiungi un'informazione». Le risposte vengono integrate dall'elaborazione automatica, oppure a mano.
- **Su Home Assistant** con File editor, Studio Code Server o Samba: modifichi i file in `/share/memoria_casa/`. Foto e documenti vanno in `foto/` e `documenti/`.
- **Dal computer** con gli script in `strumenti/`: `scarica.sh`, poi le modifiche, poi `pubblica.sh`.

## Elaborazione automatica con Claude Code (facoltativa)

Un computer sempre acceso (un Mac o un PC Linux) controlla ogni 10 minuti se nel pannello ci sono risposte nuove. Per ciascuna lancia [Claude Code](https://claude.com/claude-code) senza supervisione, con regole precise (`strumenti/elabora/ISTRUZIONI.md`): se non è sicuro fa una domanda invece di indovinare. Il risultato è una **proposta** che vedi nel pannello in «Risposte e proposte», con le modifiche esatte, e che puoi **approvare, correggere o scartare**. Le schede cambiano solo con «Approva».

Cosa serve:
- Claude Code installato e collegato al tuo account (`claude` funzionante da terminale);
- `node`, `python3`, `git`, `rsync`;
- accesso **SSH con chiave** a Home Assistant come `root`, per esempio con l'add-on *Advanced SSH & Web Terminal*. Deve poter scrivere in `/share` e avere `git` e `python3`.

Installazione:

```bash
git clone https://github.com/mtshare/memoria-casa-ha.git
cd memoria-casa-ha/strumenti
cp config.esempio.sh config.sh     # metti il nome dell'host SSH di Home Assistant
ssh <host> 'ls /share/memoria_casa' # prova: deve elencare i file YAML
./elabora/installa.sh               # macOS: avvio automatico ogni 10 minuti (launchd)
```

Su Linux, al posto di `installa.sh` aggiungi una riga a `crontab -e`:

```
*/10 * * * * /percorso/memoria-casa-ha/strumenti/elabora/elabora.sh
```

Il log è in `~/Library/Logs/memoria_casa/elabora.log` (anche su Linux, dentro la tua home).

**Privacy:** per elaborare una risposta, Claude riceve il testo della risposta, gli allegati e i file YAML della casa. Non mettere nel pannello documenti che non vuoi far leggere a un servizio esterno. Se l'elaborazione automatica non è installata, nulla esce dalla tua rete.

## Opzioni dell'add-on

| Opzione | Default | Cosa fa |
|---|---|---|
| `dashboard_ai` | `true` | Mantiene la dashboard nascosta `memoria-casa-ai` con il testo delle schede (solo amministratori, non compare nella barra laterale) |

## Licenza

MIT. Le librerie incluse hanno le loro licenze (vedi `LICENSE`).
