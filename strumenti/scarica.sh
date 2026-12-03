#!/bin/bash
# Scarica da Home Assistant i contenuti (gli ORIGINALI stanno su HA in /share/memoria_casa, con storico git dei YAML).
# Va lanciato PRIMA di modificare qualcosa sul computer. Non cancella nulla qui.
set -e
cd "$(dirname "$0")"
. ./config.sh
D="${1:-contenuti}"
mkdir -p "$D"
ssh "$MEMORIA_SSH" "cd '$MEMORIA_SHARE' && test -z \"\$(git status --porcelain)\"" || { echo "ATTENZIONE: su HA ci sono modifiche ai YAML non registrate nello storico. Controlla con: ssh $MEMORIA_SSH 'cd $MEMORIA_SHARE && git status'"; exit 1; }
rsync -rt --itemize-changes --exclude .git --exclude _inbox --exclude _proposte --exclude _stato --exclude .DS_Store "$MEMORIA_SSH:$MEMORIA_SHARE/" "$D/" | grep -v '^\.' || true
ssh "$MEMORIA_SSH" "git -C '$MEMORIA_SHARE' rev-parse HEAD" > "$D/.base_pi"
echo "Scaricato. Base: $(cut -c1-7 "$D/.base_pi")"
