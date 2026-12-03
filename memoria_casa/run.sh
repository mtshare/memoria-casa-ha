#!/usr/bin/with-contenv sh
# Memoria della casa — avvio dell'add-on.
# Contenuti (gli originali) in /share/memoria_casa: YAML con storico git, documenti/, foto/, tour/.
# Al primo avvio, se la cartella è vuota, copia la casa di esempio. Non sovrascrive mai contenuti esistenti.
export HOME=/root
D=/share/memoria_casa
mkdir -p "$D"
if [ ! -f "$D/casa.yaml" ]; then
  echo "Prima installazione: copio la casa di esempio in $D"
  cp -n /esempio/*.yaml "$D/"
  mkdir -p "$D/documenti" "$D/foto"
fi
git config --global --add safe.directory "$D"
git config --global user.name "Memoria casa"
git config --global user.email "memoria-casa@localhost"
if [ ! -d "$D/.git" ]; then
  echo "Creo lo storico delle modifiche (git) in $D"
  [ -f "$D/.gitignore" ] || printf '/*\n!/*.yaml\n!/.gitignore\n' > "$D/.gitignore"
  git -C "$D" init -q -b main && git -C "$D" add -A && git -C "$D" commit -qm "Inizio storico"
fi
python3 /api.py &
echo "Memoria della casa: nginx su 8099 (solo Ingress), api su 127.0.0.1:8100"
exec nginx -g 'daemon off;'
