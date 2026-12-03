# Configurazione degli strumenti sul computer. Copia questo file in config.sh e adattalo.
# Host SSH di Home Assistant (alias in ~/.ssh/config, utente root, add-on «Advanced SSH & Web Terminal» o simile).
# Deve poter leggere/scrivere /share e avere git e python3 (l'add-on Advanced SSH li ha).
MEMORIA_SSH="homeassistant"
# Cartella dei contenuti su HA (non cambiarla se usi l'add-on).
MEMORIA_SHARE="/share/memoria_casa"
# Solo per chi sviluppa l'add-on come add-on locale in /addons: 1 = pubblica.sh copia anche il codice.
MEMORIA_ADDON_LOCALE=0
