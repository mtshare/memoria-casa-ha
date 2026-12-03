#!/bin/bash
# Pubblica su Home Assistant i contenuti modificati sul computer (in /share/memoria_casa, gli ORIGINALI).
# Si rifiuta se su HA i YAML sono cambiati dopo l'ultimo ./scarica.sh (es. una proposta approvata dal pannello).
# Non cancella nulla su HA (niente --delete). Ogni pubblicazione diventa un passo dello storico git.
# La dashboard nascosta per l'AI la aggiorna l'add-on da solo, entro un minuto.
set -e
cd "$(dirname "$0")"
. ./config.sh
MSG="${1:-Pubblicazione dal computer}"
node verifica.js
PI=$(ssh "$MEMORIA_SSH" "cd '$MEMORIA_SHARE' && { git status --porcelain | grep -q . && echo SPORCO || git rev-parse HEAD; }")
if [ "$PI" = SPORCO ]; then echo "STOP: su HA ci sono modifiche ai YAML non registrate. Controlla prima (ssh $MEMORIA_SSH 'cd $MEMORIA_SHARE && git status')."; exit 1; fi
if [ "$PI" != "$(cat contenuti/.base_pi 2>/dev/null)" ]; then echo "STOP: i contenuti su HA sono cambiati dopo l'ultimo ./scarica.sh (proposte approvate dal pannello?). Esegui ./scarica.sh, ricontrolla le tue modifiche e ripubblica."; exit 1; fi
if [ "${MEMORIA_ADDON_LOCALE:-0}" = 1 ]; then
  rsync -rt --itemize-changes --exclude .DS_Store addon/memoria_casa/ "$MEMORIA_SSH:/addons/memoria_casa/"
  ssh "$MEMORIA_SSH" 'find /addons/memoria_casa -type d -exec chmod 755 {} + ; find /addons/memoria_casa -type f -exec chmod 644 {} +'
fi
rsync -rt --itemize-changes --exclude .DS_Store --exclude .base_pi contenuti/ "$MEMORIA_SSH:$MEMORIA_SHARE/" | grep -v '^\.' || true
# (file con permessi 600, es. da iCloud, nginx non li leggerebbe)
ssh "$MEMORIA_SSH" "cd '$MEMORIA_SHARE' && find . \( -name .git -o -name _inbox -o -name _proposte -o -name _stato \) -prune -o -type d -exec chmod 755 {} + -o -type f -exec chmod 644 {} +"
ssh "$MEMORIA_SSH" "cd '$MEMORIA_SHARE' && git add -A && { git diff --cached --quiet || git commit -qm \"$MSG\"; } && git rev-parse HEAD" > contenuti/.base_pi
echo "Storico su HA: $(cut -c1-7 contenuti/.base_pi). La dashboard per l'AI si aggiorna da sola entro un minuto."
[ "${MEMORIA_ADDON_LOCALE:-0}" = 1 ] && echo "Se è cambiato il codice dell'add-on, alza version in addon/memoria_casa/config.yaml e aggiorna l'add-on."
exit 0
