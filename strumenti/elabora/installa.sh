#!/bin/bash
# Installa (o aggiorna) l'elaborazione automatica sul Mac: copia gli script fuori dalla Scrivania
# (i servizi launchd non possono leggere ~/Desktop) e registra il job launchd ogni 10 minuti.
# Solo macOS (su Linux: una riga di cron, vedi README). Rilanciare dopo ogni modifica a elabora/, config.sh o LEGGIMI.md.
set -e
cd "$(dirname "$0")/.."
DEST="$HOME/Library/Application Support/memoria_casa/bin"
[ -f config.sh ] || { echo "Manca config.sh: copia config.esempio.sh in config.sh e adattalo."; exit 1; }
mkdir -p "$DEST/elabora" "$DEST/addon/memoria_casa/app/lib" "$HOME/Library/Logs/memoria_casa"
cp elabora/elabora.sh elabora/costruisci_proposta.py elabora/ISTRUZIONI.md "$DEST/elabora/"
cp LEGGIMI.md config.sh "$DEST/"
cp addon/memoria_casa/app/lib/js-yaml.js "$DEST/addon/memoria_casa/app/lib/"
chmod +x "$DEST/elabora/elabora.sh" "$DEST/elabora/costruisci_proposta.py"
PL="$HOME/Library/LaunchAgents/local.memoria-casa.elabora.plist"
cat > "$PL" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>local.memoria-casa.elabora</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$DEST/elabora/elabora.sh</string></array>
  <key>StartInterval</key><integer>600</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/memoria_casa/launchd.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/memoria_casa/launchd.log</string>
</dict></plist>
PLIST
launchctl bootout "gui/$(id -u)/local.memoria-casa.elabora" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PL"
echo "Installato: ogni 10 minuti. Log: ~/Library/Logs/memoria_casa/elabora.log"
