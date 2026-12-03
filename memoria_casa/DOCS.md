# Memoria della casa

Pannello locale con tutte le informazioni della casa: impianti, finiture, stanze, arredi, lavori e ditte, pratiche, documenti (PDF dentro il pannello), foto, scadenze e un tour 360°.

- Si apre dalla barra laterale di Home Assistant (Ingress): serve il login di HA, nessuna porta aperta. Solo amministratori.
- I contenuti stanno in `/share/memoria_casa/` (file YAML + cartelle `documenti/`, `foto/`, `tour/`) e finiscono nei backup di HA. Al primo avvio viene copiata una **casa di esempio** da sostituire.
- Ogni modifica ai YAML resta in uno **storico git** in quella cartella: si può sempre tornare indietro.
- **Cosa manca → Rispondi**: per ogni informazione mancante puoi scrivere la risposta e allegare foto o PDF dal telefono. Le risposte vanno in `/share/memoria_casa/_inbox/`.
- **Elaborazione automatica (facoltativa)**: un computer con [Claude Code](https://claude.com/claude-code) e accesso SSH a HA legge le risposte ogni 10 minuti e prepara una **proposta di modifica**; la approvi, correggi o scarti in «Risposte e proposte». Nulla cambia senza il tuo «Approva». Istruzioni nel README del repository (cartella `strumenti/`).
- **Dashboard per l'AI** (opzione `dashboard_ai`, attiva di default): l'add-on mantiene una dashboard nascosta `memoria-casa-ai` (solo admin, fuori dalla barra laterale) con tutto il testo delle schede, così un assistente AI collegato a Home Assistant (per esempio Claude con l'MCP di HA) può rispondere alle domande sulla casa.

Schema dei file YAML ed esempi: vedi `strumenti/LEGGIMI.md` nel repository.
