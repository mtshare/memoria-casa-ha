#!/bin/bash
# Memoria della casa — elaborazione automatica delle risposte scritte nel pannello (piano B).
# Lanciato ogni 10 minuti (macOS: launchd, vedi installa.sh; Linux: cron). Se non c'è niente da fare esce subito.
# Per ogni risposta «nuova» in /share/memoria_casa/_inbox: Claude Code (headless, `claude -p`) prepara una proposta
# in /share/memoria_casa/_proposte/<id>/ — il proprietario la approva, corregge o scarta dal pannello.
# Configurazione: config.sh accanto alla cartella elabora/ (MEMORIA_SSH, MEMORIA_SHARE).
# Per provarlo in locale: MEMORIA_LOCALE=/percorso/copia ./elabora.sh  (niente ssh, niente dashboard)
set -uo pipefail
QUI="$(cd "$(dirname "$0")" && pwd)"; BASE="$(dirname "$QUI")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
LAV="${MEMORIA_LAVORO:-$HOME/Library/Application Support/memoria_casa}"
LOG="$HOME/Library/Logs/memoria_casa/elabora.log"
mkdir -p "$LAV" "$(dirname "$LOG")"
[ -f "$BASE/config.sh" ] && . "$BASE/config.sh"
SSHH="${MEMORIA_SSH:-homeassistant}"
ROOT="${MEMORIA_LOCALE:-${MEMORIA_SHARE:-/share/memoria_casa}}"
log() { echo "$(date '+%F %T') $*" >> "$LOG"; }
pi() { if [ -n "${MEMORIA_LOCALE:-}" ]; then bash -c "$1"; else ssh -o BatchMode=yes -o ConnectTimeout=15 "$SSHH" "$1"; fi; }
rem() { if [ -n "${MEMORIA_LOCALE:-}" ]; then echo "$1"; else echo "$SSHH:$1"; fi; }

# un solo giro alla volta (i giri lunghi non si sovrappongono)
LOCK="$LAV/lock.d"
if ! mkdir "$LOCK" 2>/dev/null; then
  [ -n "$(find "$LOCK" -maxdepth 0 -mmin +120 2>/dev/null)" ] && rm -rf "$LOCK" && mkdir "$LOCK" || exit 0
fi
trap 'rm -rf "$LOCK"' EXIT

pi "test -d '$ROOT'" 2>/dev/null || { log "Home Assistant non raggiungibile via ssh ($SSHH)"; exit 0; }

# (la dashboard nascosta per l'AI la aggiorna l'add-on da solo)

# --- risposte nuove ------------------------------------------------------------------------
NUOVE=$(pi "cd '$ROOT/_inbox' 2>/dev/null && grep -rl --include=risposta.json '\"stato\": \"nuova\"' . 2>/dev/null | cut -d/ -f2 | sort")
[ -z "$NUOVE" ] && exit 0

STATO_PY='import fcntl,json,os,sys,time
root,rid,stato=sys.argv[1:4]; extra=json.loads(sys.argv[4]) if len(sys.argv)>4 else {}
os.makedirs(root+"/_stato",exist_ok=True); l=open(root+"/_stato/lock","w"); fcntl.flock(l,fcntl.LOCK_EX)
p=f"{root}/_inbox/{rid}/risposta.json"; r=json.load(open(p))
if extra.pop("_errore",None): r["tentativi"]=r.get("tentativi",0)+1; stato="errore" if r["tentativi"]>=3 else "nuova"
r.update(stato=stato,aggiornata=time.strftime("%Y-%m-%dT%H:%M:%S"),**extra)
t=p+".tmp"; json.dump(r,open(t,"w"),ensure_ascii=False,indent=1); os.replace(t,p)'
stato() { local s; s=$(printf '%q ' "$@"); pi "python3 -c $(printf '%q' "$STATO_PY") '$ROOT' $s"; }

for RID in $NUOVE; do
  log "risposta $RID: inizio"
  stato "$RID" in_lavorazione
  W="$LAV/lavoro/$RID"; rm -rf "$W"; mkdir -p "$W/risposta"
  # copia di lavoro dei YAML, con git locale: il diff ha gli stessi hash del Pi (serve per integrare dopo)
  rsync -rt --include='*.yaml' --exclude='*' "$(rem "$ROOT")/" "$W/" || { stato "$RID" nuova '{"_errore":1}'; continue; }
  ( cd "$W" && git init -q && git -c user.name=elabora -c user.email=elabora@localhost add -A -- '*.yaml' && git -c user.name=elabora -c user.email=elabora@localhost commit -qm base ) || { stato "$RID" nuova '{"_errore":1}'; continue; }
  rsync -rt "$(rem "$ROOT/_inbox/$RID")/" "$W/risposta/"
  PREC=$(python3 -c "import json,sys;r=json.load(open(sys.argv[1]));print((r.get('rif') or {}).get('proposta',''))" "$W/risposta/risposta.json")
  if [ -n "$PREC" ]; then
    mkdir -p "$W/precedente"
    rsync -rt --exclude nuovi --exclude allegati "$(rem "$ROOT/_proposte/$PREC")/" "$W/precedente/" 2>/dev/null
    python3 -c "import json,sys;print('Nota del proprietario sulla proposta precedente:\n'+json.load(open(sys.argv[1])).get('testo',''))" "$W/risposta/risposta.json" > "$W/precedente/nota_del_proprietario.txt"
    # le risposte originali (con i loro allegati)
    for OR in $(python3 -c "import json,sys;print(' '.join((json.load(open(sys.argv[1])).get('rif') or {}).get('risposte',[])))" "$W/risposta/risposta.json"); do
      mkdir -p "$W/precedente/risposta_$OR"; rsync -rt "$(rem "$ROOT/_inbox/$OR")/" "$W/precedente/risposta_$OR/"
    done
  fi
  cp "$QUI/ISTRUZIONI.md" "$BASE/LEGGIMI.md" "$W/"
  pi "cd '$ROOT' && find -L foto documenti -type f 2>/dev/null | sort" > "$W/file_esistenti.txt"

  ( cd "$W" && perl -e 'alarm shift; exec @ARGV' 1800 claude -p \
      "Leggi ISTRUZIONI.md in questa cartella e seguile: integra la risposta in risposta/ e scrivi esito.json." \
      --permission-mode acceptEdits --allowedTools "Read,Edit,Write,Glob,Grep" --output-format json \
      > "$W/claude.json" 2> "$W/claude.err" )
  if [ ! -s "$W/esito.json" ]; then
    log "risposta $RID: Claude non ha prodotto esito.json ($(tail -c 300 "$W/claude.err" | tr '\n' ' '))"
    stato "$RID" nuova '{"_errore":1}'; continue
  fi

  # controlli e costruzione della proposta
  PID="p$RID"; P="$LAV/proposte/$PID"; rm -rf "$P"; mkdir -p "$P/nuovi" "$P/allegati"
  if ! OUT=$(python3 "$QUI/costruisci_proposta.py" "$W" "$P" "$PID" "$RID" "$BASE/addon/memoria_casa/app/lib/js-yaml.js" 2>&1); then
    log "risposta $RID: proposta scartata dai controlli: $OUT"
    stato "$RID" nuova "{\"_errore\":1,\"ultimo_errore\":$(python3 -c 'import json,sys;print(json.dumps(sys.argv[1][:500]))' "$OUT")}"; continue
  fi
  rsync -rt "$P/" "$(rem "$ROOT/_proposte/$PID")/" && pi "chmod -R a+rX '$ROOT/_proposte/$PID'" \
    && stato "$RID" proposta "{\"proposta\":\"$PID\"}" && log "risposta $RID: proposta $PID pronta ($OUT)" \
    || { log "risposta $RID: invio della proposta fallito"; stato "$RID" nuova '{"_errore":1}'; }
done
