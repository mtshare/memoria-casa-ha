"""Dashboard nascosta «memoria-casa-ai»: copia testuale di tutti i contenuti, che un'AI collegata a Home Assistant
(es. Claude con l'MCP di HA) può leggere per rispondere alle domande sulla casa.
La rigenera l'add-on da solo quando cambia lo storico git dei contenuti (thread in api.py).
Serve `homeassistant_api: true` nell'add-on: parla con HA via websocket usando SUPERVISOR_TOKEN (nessun token da creare)."""
import base64, datetime, json, os, re, socket, struct
import yaml

URL_PATH = "memoria-casa-ai"


def _carica(root, f):
    with open(os.path.join(root, f), encoding="utf-8") as fh:
        return yaml.load(fh, Loader=yaml.BaseLoader) or {}  # tutto come testo (come CORE_SCHEMA per le date)


def _pulisci(t):
    return re.sub(r"\{\{|\}\}|\{%|%\}|\{#|#\}", lambda m: " ".join(m.group(0)), str(t or ""))  # niente template Jinja


def prossima(v):
    if v.get("prossima"):
        return str(v["prossima"])
    if not v.get("ultima"):
        return None
    m = re.search(r"ogni\s+(\d+)\s+(mes|ann)", str(v.get("frequenza") or ""), re.I)
    try:
        d = datetime.date.fromisoformat(str(v["ultima"])[:10])
    except ValueError:
        return None
    if not m:
        return None
    n = int(m.group(1))
    if m.group(2).lower() == "mes":
        y, mo = divmod(d.month - 1 + n, 12)
        d = d.replace(year=d.year + y, month=mo + 1, day=min(d.day, 28))
    else:
        d = d.replace(year=d.year + n, day=min(d.day, 28))
    return d.isoformat()


def _scheda(k):
    t = f"### {k.get('titolo', '')}{' — ' + k['sottotitolo'] if k.get('sottotitolo') else ''}\n"
    for a, b in (("Dove", k.get("dove")), ("Quando", k.get("quando")), ("Chi", k.get("chi"))):
        if b:
            t += f"- **{a}**: {b}\n"
    for a, b in (k.get("dati") or {}).items():
        t += f"- **{a}**: {b}\n"
    if k.get("testo"):
        t += "\n" + str(k["testo"]).strip() + "\n"
    if k.get("manutenzione"):
        t += "\n**Manutenzione e scadenze:**\n"
        for v in k["manutenzione"]:
            q = prossima(v)
            parti = [v.get("frequenza") and f"frequenza: {v['frequenza']}", v.get("ultima") and f"ultima: {v['ultima']}", q and f"prossima: {q}", v.get("note")]
            t += f"- {v.get('cosa', '')}" + "".join(" · " + p for p in parti if p) + "\n"
    if k.get("documenti"):
        t += "\n**Documenti** (nel pannello «Memoria casa», cartella documenti/):\n" + "\n".join(f"- {d.get('titolo', '')} → `{d.get('file', '')}`" for d in k["documenti"]) + "\n"
    if k.get("foto"):
        t += "\n**Foto:** " + ", ".join(f if isinstance(f, str) else f"{f.get('titolo', '')} ({f.get('file', '')})" for f in k["foto"]) + "\n"
    if k.get("link"):
        t += "\n**In Home Assistant:** " + ", ".join(f"{l.get('titolo', '')} ({l.get('url', '')})" for l in k["link"]) + "\n"
    if k.get("mancano"):
        t += "\n**Informazioni ancora mancanti:**\n" + "\n".join(f"- {m}" for m in k["mancano"]) + "\n"
    return t


def genera(root):
    oggi = datetime.date.today().isoformat()
    casa = _carica(root, "casa.yaml")
    cards = []
    intro = ("# Memoria della casa — versione testuale per l'AI\n\n"
             "Questa dashboard nascosta è una **copia automatica** dei contenuti del pannello «Memoria casa» (add-on), "
             f"rigenerata a ogni modifica. Fonte: file YAML in `/share/memoria_casa/`. Generata il {oggi}. "
             "Non modificarla a mano: verrebbe sovrascritta.\n\n"
             "**Per chi risponde:** usa questi testi per rispondere alle domande sulla casa. Se un dato non c'è, dillo (non inventare) "
             "e guarda la lista «Informazioni ancora mancanti». I documenti originali sono citati per titolo e percorso ma il loro testo qui non c'è. "
             "Le date sono AAAA-MM-GG.\n\n"
             f"## {casa.get('titolo', '')}\n{casa.get('sottotitolo', '')}\n\n")
    for a, b in (casa.get("dati") or {}).items():
        intro += f"- **{a}**: {b}\n"
    if casa.get("storia"):
        intro += f"\n**Storia della casa:**\n{str(casa['storia']).strip()}\n"
    if casa.get("collegamenti"):
        intro += "\n**Dashboard di HA collegate:** " + ", ".join(f"{l.get('titolo', '')} ({l.get('url', '')})" for l in casa["collegamenti"]) + "\n"
    cards.append(intro)
    scad = []
    for s in casa.get("sezioni") or []:
        try:
            sez = _carica(root, s["file"])
        except (OSError, yaml.YAMLError) as e:
            cards.append(f"## {s.get('id', '?')}\n(errore nel file: {e})\n")
            continue
        t = f"## {sez.get('titolo', '')}\n{sez.get('descrizione', '')}\n\n"
        for k in sez.get("schede") or []:
            t += _scheda(k) + "\n"
            for v in k.get("manutenzione") or []:
                scad.append((prossima(v) or "", v.get("cosa", ""), k.get("titolo", ""), v.get("frequenza")))
        if sez.get("cronologia"):
            t += "### Cronologia dei lavori\n" + "\n".join(f"- {c.get('data', '')} — {c.get('lavoro', '')} ({c.get('ditta', '')})" for c in sez["cronologia"]) + "\n\n"
        if sez.get("ditte"):
            t += "### Ditte e professionisti\n" + "\n".join(
                f"- **{d.get('nome', '')}**{' (' + d['referente'] + ')' if d.get('referente') else ''}: {d.get('cosa', '')}{' — ' + d['contatti'] if d.get('contatti') else ''}"
                for d in sez["ditte"]) + "\n\n"
        if sez.get("mancano"):
            t += "**Informazioni ancora mancanti:**\n" + "\n".join(f"- {m}" for m in sez["mancano"]) + "\n"
        cards.append(t)
    scad.sort(key=lambda x: x[0] or "9999")
    cards.insert(1, f"## Scadenze e manutenzioni (riepilogo al {oggi})\n" + "\n".join(
        f"- {(q + (' (**SCADUTA**)' if q < oggi else '')) if q else 'senza data'} — {cosa} ({dove}){' · ' + f if f else ''}" for q, cosa, dove, f in scad) + "\n")
    return {"title": "Memoria casa (testo per AI)",
            "views": [{"title": "Memoria casa", "path": "testo", "type": "panel",
                       "cards": [{"type": "vertical-stack", "cards": [{"type": "markdown", "content": _pulisci(c)} for c in cards]}]}]}


class _WS:
    """Client websocket minimo (solo libreria standard) verso HA tramite il Supervisor."""

    def __init__(self):
        self.s = socket.create_connection(("supervisor", 80), timeout=30)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET /core/websocket HTTP/1.1\r\nHost: supervisor\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                        f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            c = self.s.recv(4096)
            if not c:
                raise ConnectionError("websocket chiuso")
            buf += c
        if b" 101 " not in buf.split(b"\r\n")[0]:
            raise ConnectionError(buf.split(b"\r\n")[0].decode(errors="replace"))
        self.resto, self.n = buf.split(b"\r\n\r\n", 1)[1], 0
        self.ricevi()  # auth_required
        self.manda({"type": "auth", "access_token": os.environ["SUPERVISOR_TOKEN"]})
        r = self.ricevi()
        if r.get("type") != "auth_ok":
            raise PermissionError("autenticazione websocket: " + str(r))

    def _leggi(self, n):
        while len(self.resto) < n:
            c = self.s.recv(65536)
            if not c:
                raise ConnectionError("websocket chiuso")
            self.resto += c
        b, self.resto = self.resto[:n], self.resto[n:]
        return b

    def manda(self, obj):
        data = json.dumps(obj).encode()
        h = bytearray([0x81])
        n = len(data)
        if n < 126:
            h.append(0x80 | n)
        elif n < 65536:
            h += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            h += bytes([0x80 | 127]) + struct.pack(">Q", n)
        mask = os.urandom(4)
        self.s.sendall(bytes(h) + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def ricevi(self):
        msg = b""
        while True:
            b0, b1 = self._leggi(2)
            n = b1 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._leggi(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._leggi(8))[0]
            data = self._leggi(n)
            op = b0 & 0x0F
            if op == 9:  # ping
                continue
            msg += data
            if b0 & 0x80:
                return json.loads(msg)

    def chiama(self, obj):
        self.n += 1
        self.manda(dict(obj, id=self.n))
        while True:
            r = self.ricevi()
            if r.get("id") == self.n:
                return r

    def chiudi(self):
        try:
            self.s.close()
        except OSError:
            pass


def pubblica(root):
    """Crea (se manca) e aggiorna la dashboard nascosta. Ritorna una breve descrizione o solleva un'eccezione."""
    config = genera(root)
    ws = _WS()
    try:
        el = ws.chiama({"type": "lovelace/dashboards/list"})
        if not any(d.get("url_path") == URL_PATH for d in el.get("result") or []):
            r = ws.chiama({"type": "lovelace/dashboards/create", "url_path": URL_PATH, "title": "Memoria casa AI",
                           "icon": "mdi:robot-outline", "show_in_sidebar": False, "require_admin": True, "mode": "storage"})
            if not r.get("success"):
                raise RuntimeError("creazione dashboard: " + str(r.get("error")))
        r = ws.chiama({"type": "lovelace/config/save", "url_path": URL_PATH, "config": config})
        if not r.get("success"):
            raise RuntimeError("salvataggio dashboard: " + str(r.get("error")))
    finally:
        ws.chiudi()
    return f"{len(config['views'][0]['cards'][0]['cards'])} blocchi, {len(json.dumps(config)) // 1024} KB"
