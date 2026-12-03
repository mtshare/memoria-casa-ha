#!/usr/bin/env python3
"""Memoria della casa — piccolo servizio per risposte e proposte (solo libreria standard).

Ascolta su 127.0.0.1:8100; nginx gli passa /api/ (e nginx accetta solo il proxy Ingress di HA).
Dati in /share/memoria_casa:
  _inbox/<rid>/risposta.json (+ allegati)   risposte scritte dal pannello
  _proposte/<pid>/proposta.json             proposte di modifica preparate da Claude sul Mac
      nuovi/<file>.yaml                     versione proposta dei YAML
      allegati/...                          file da copiare in foto/ o documenti/
Una proposta si applica SOLO con «Approva»: controlla che i YAML non siano cambiati nel frattempo,
non sovrascrive mai foto o documenti esistenti e registra tutto nello storico git.
"""
import fcntl, hashlib, json, os, re, shutil, subprocess, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote

ROOT = os.environ.get("MEMORIA_ROOT", "/share/memoria_casa")
INBOX, PROP = os.path.join(ROOT, "_inbox"), os.path.join(ROOT, "_proposte")
MAX_FILE = 60 * 1024 * 1024
YAML_OK = re.compile(r"^[a-z0-9_-]+\.yaml$")
DEST_OK = re.compile(r"^(foto|documenti)/[^\x00]+$")
NOME_OK = re.compile(r"[^A-Za-z0-9._ -]+")


def ora():
    return time.strftime("%Y-%m-%dT%H:%M:%S")


def leggi(p, default=None):
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def scrivi(p, obj):
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, p)


def sha(p):
    if not os.path.isfile(p):
        return None
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def dentro(base, rel):
    """Percorso assoluto di rel dentro base, o None se esce da base."""
    p = os.path.realpath(os.path.join(base, rel))
    return p if p.startswith(os.path.realpath(base) + os.sep) else None


class Blocco:
    def __enter__(self):
        os.makedirs(os.path.join(ROOT, "_stato"), exist_ok=True)
        self.f = open(os.path.join(ROOT, "_stato", "lock"), "w")
        fcntl.flock(self.f, fcntl.LOCK_EX)

    def __exit__(self, *a):
        fcntl.flock(self.f, fcntl.LOCK_UN)
        self.f.close()


def elenco(cartella, nome):
    out = []
    if os.path.isdir(cartella):
        for d in sorted(os.listdir(cartella), reverse=True):
            j = leggi(os.path.join(cartella, d, nome))
            if j:
                out.append(j)
    return out


def git(*args):
    r = subprocess.run(["git", "-C", ROOT, *args], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError("git " + " ".join(args) + ": " + (r.stderr or r.stdout).strip())
    return r.stdout.strip()


def approva(pid):
    d = dentro(PROP, pid)
    pr = leggi(os.path.join(d, "proposta.json")) if d else None
    if not pr:
        return 404, {"errore": "Proposta inesistente"}
    if pr.get("stato") != "da_approvare":
        return 409, {"errore": "Proposta già " + pr.get("stato", "?")}
    if pr.get("tipo") != "modifica":
        return 400, {"errore": "Questa è una domanda: rispondi con «Correggi / rispondi»"}
    if subprocess.run(["git", "-C", ROOT, "status", "--porcelain"], capture_output=True, text=True).stdout.strip():
        return 409, {"errore": "Sul Pi ci sono modifiche non registrate: serve un controllo dal Mac"}
    # controlli prima di toccare qualsiasi cosa
    invariati = True
    for f in pr.get("files", []):
        if not YAML_OK.match(f["path"]):
            return 400, {"errore": "File non ammesso: " + f["path"]}
        if sha(os.path.join(d, "nuovi", f["path"])) != f.get("sha_nuovo"):
            return 400, {"errore": "Proposta incompleta: " + f["path"]}
        if sha(os.path.join(ROOT, f["path"])) != f.get("sha_base"):
            invariati = False
    patch = os.path.join(d, "modifiche.patch")
    if pr.get("files") and not invariati:
        # il file è cambiato nel frattempo (es. un'altra proposta approvata): provo a integrare con git
        if not os.path.isfile(patch):
            return 409, {"errore": "Le schede sono cambiate dopo la proposta: va rifatta (usa «Correggi»)"}
        chk = subprocess.run(["git", "-C", ROOT, "apply", "--check", "--3way", patch], capture_output=True, text=True)
        if chk.returncode:
            return 409, {"errore": "Le schede sono cambiate dopo la proposta e le modifiche non si integrano da sole: usa «Correggi» per farla rifare"}
    for c in pr.get("copie", []):
        dest = dentro(ROOT, c["a"]) if DEST_OK.match(c["a"]) else None
        src = dentro(d, c["da"])
        if not dest or not src or not os.path.isfile(src):
            return 400, {"errore": "Copia non ammessa: " + c["a"]}
        if os.path.exists(dest):
            return 409, {"errore": "Esiste già: " + c["a"] + " (non sovrascrivo)"}
    # applica
    for c in pr.get("copie", []):
        dest = dentro(ROOT, c["a"])
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy2(dentro(d, c["da"]), dest)
        os.chmod(dest, 0o644)
    if invariati:
        for f in pr.get("files", []):
            shutil.copy2(os.path.join(d, "nuovi", f["path"]), os.path.join(ROOT, f["path"]))
            os.chmod(os.path.join(ROOT, f["path"]), 0o644)
    else:
        r = subprocess.run(["git", "-C", ROOT, "apply", "--3way", patch], capture_output=True, text=True)
        if r.returncode or subprocess.run(["git", "-C", ROOT, "diff", "--name-only", "--diff-filter=U"], capture_output=True, text=True).stdout.strip():
            subprocess.run(["git", "-C", ROOT, "checkout", "HEAD", "--", "."], capture_output=True)  # torna allo stato prima dell'approvazione
            for c in pr.get("copie", []):  # erano file nuovi (controllato sopra): li tolgo
                p = dentro(ROOT, c["a"])
                if p and os.path.isfile(p):
                    os.remove(p)
            return 409, {"errore": "Integrazione non riuscita: usa «Correggi» per farla rifare"}
    git("add", "-A")
    git("commit", "-qm", f"Approvata dal pannello: {pr.get('titolo', pid)} [{pid}]")
    pr.update(stato="approvata", decisa=ora(), commit=git("rev-parse", "HEAD"))
    scrivi(os.path.join(d, "proposta.json"), pr)
    for rid in pr.get("risposte", []):
        imposta_risposta(rid, "integrata")
    return 200, {"ok": True, "commit": pr["commit"][:7]}


def imposta_risposta(rid, stato, **extra):
    d = dentro(INBOX, rid)
    r = leggi(os.path.join(d, "risposta.json")) if d else None
    if r:
        r.update(stato=stato, aggiornata=ora(), **extra)
        scrivi(os.path.join(d, "risposta.json"), r)
    return r


def nuova_risposta(corpo, rif=None):
    rid = time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:6]
    d = os.path.join(INBOX, rid)
    os.makedirs(d)
    voce = corpo.get("voce") or None
    if voce:
        voce = {k: str(voce.get(k) or "")[:1000] for k in ("sezione", "scheda", "testo", "titolo_scheda")}
    r = {"id": rid, "creata": ora(), "stato": "in_arrivo", "voce": voce,
         "testo": str(corpo.get("testo") or "")[:20000], "allegati": []}
    if rif:
        r["rif"] = rif
    scrivi(os.path.join(d, "risposta.json"), r)
    return r


class H(BaseHTTPRequestHandler):
    server_version = "memoria-casa"

    def log_message(self, *a):
        pass

    def manda(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def corpo(self, limite=1 << 20):
        n = int(self.headers.get("Content-Length") or 0)
        if n > limite:
            raise ValueError("troppo grande")
        return self.rfile.read(n)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/api/stato":
            return self.manda(200, {"risposte": elenco(INBOX, "risposta.json"), "proposte": elenco(PROP, "proposta.json")})
        self.manda(404, {"errore": "?"})

    def do_PUT(self):
        u = urlparse(self.path)
        m = re.fullmatch(r"/api/risposta/([\w-]+)/allegato", u.path)
        if not m:
            return self.manda(404, {"errore": "?"})
        d = dentro(INBOX, m.group(1))
        r = leggi(os.path.join(d, "risposta.json")) if d else None
        if not r or r["stato"] != "in_arrivo":
            return self.manda(409, {"errore": "Risposta chiusa"})
        nome = NOME_OK.sub("_", unquote(parse_qs(u.query).get("nome", ["allegato"])[0]))[:120].strip(" .") or "allegato"
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_FILE:
            return self.manda(413, {"errore": "File troppo grande (max 60 MB)"})
        base, ext = os.path.splitext(nome)
        i, p = 1, os.path.join(d, nome)
        while os.path.exists(p):
            i += 1
            p = os.path.join(d, f"{base}_{i}{ext}")
        with open(p + ".part", "wb") as f:
            resto = n
            while resto:
                b = self.rfile.read(min(resto, 1 << 20))
                if not b:
                    break
                f.write(b)
                resto -= len(b)
        if resto:
            os.remove(p + ".part")
            return self.manda(400, {"errore": "Caricamento interrotto"})
        os.replace(p + ".part", p)
        with Blocco():
            r = leggi(os.path.join(d, "risposta.json"))
            r["allegati"].append(os.path.basename(p))
            scrivi(os.path.join(d, "risposta.json"), r)
        self.manda(200, {"ok": True, "nome": os.path.basename(p)})

    def do_POST(self):
        u = urlparse(self.path)
        try:
            corpo = json.loads(self.corpo() or b"{}")
        except ValueError:
            return self.manda(400, {"errore": "Richiesta non valida"})
        with Blocco():
            if u.path == "/api/risposta":
                if not (corpo.get("testo") or "").strip() and not corpo.get("conAllegati"):
                    return self.manda(400, {"errore": "Scrivi qualcosa o allega un file"})
                return self.manda(200, nuova_risposta(corpo))
            m = re.fullmatch(r"/api/risposta/([\w-]+)/(chiudi|ritira)", u.path)
            if m:
                d = dentro(INBOX, m.group(1))
                r = leggi(os.path.join(d, "risposta.json")) if d else None
                if not r:
                    return self.manda(404, {"errore": "Risposta inesistente"})
                if m.group(2) == "chiudi" and r["stato"] == "in_arrivo":
                    return self.manda(200, imposta_risposta(r["id"], "nuova"))
                if m.group(2) == "ritira" and r["stato"] in ("in_arrivo", "nuova"):
                    return self.manda(200, imposta_risposta(r["id"], "ritirata"))
                return self.manda(409, {"errore": "Non si può più cambiare: stato " + r["stato"]})
            m = re.fullmatch(r"/api/proposta/([\w-]+)/(approva|scarta|correggi)", u.path)
            if m:
                pid, az = m.groups()
                if az == "approva":
                    try:
                        return self.manda(*approva(pid))
                    except Exception as e:  # noqa: BLE001
                        return self.manda(500, {"errore": str(e)})
                d = dentro(PROP, pid)
                pr = leggi(os.path.join(d, "proposta.json")) if d else None
                if not pr or pr.get("stato") != "da_approvare":
                    return self.manda(409, {"errore": "Proposta non più modificabile"})
                nota = str(corpo.get("nota") or "").strip()[:20000]
                if az == "scarta":
                    pr.update(stato="scartata", decisa=ora(), nota=nota)
                    scrivi(os.path.join(d, "proposta.json"), pr)
                    for rid in pr.get("risposte", []):
                        imposta_risposta(rid, "scartata")
                    return self.manda(200, {"ok": True})
                if not nota:
                    return self.manda(400, {"errore": "Scrivi cosa correggere o la risposta alla domanda"})
                pr.update(stato="da_rifare", decisa=ora(), nota=nota)
                scrivi(os.path.join(d, "proposta.json"), pr)
                r = nuova_risposta({"testo": nota, "voce": corpo.get("voce")}, rif={"proposta": pid, "risposte": pr.get("risposte", [])})
                for rid in pr.get("risposte", []):
                    imposta_risposta(rid, "sostituita", da=r["id"])
                return self.manda(200, imposta_risposta(r["id"], "nuova"))
        self.manda(404, {"errore": "?"})


def opzioni():
    return leggi("/data/options.json", {}) or {}


def sorveglia_dashboard():
    """Rigenera la dashboard nascosta per l'AI quando cambia lo storico (proposta approvata, pubblicazione dal computer)."""
    import threading
    import dashboard_ai

    def giro():
        ultimo, attesa = leggi(os.path.join(ROOT, "_stato", "dashboard.json"), {}).get("head"), 60
        while True:
            try:
                head = git("rev-parse", "HEAD")
                if head != ultimo:
                    with Blocco():
                        info = dashboard_ai.pubblica(ROOT)
                    ultimo, attesa = head, 60
                    scrivi(os.path.join(ROOT, "_stato", "dashboard.json"), {"head": head, "quando": ora(), "info": info})
                    print(f"Dashboard {dashboard_ai.URL_PATH} aggiornata ({info})", flush=True)
            except Exception as e:  # noqa: BLE001
                print(f"Dashboard {dashboard_ai.URL_PATH} non aggiornata: {e}", flush=True)
                attesa = min(attesa * 2, 1800)
            time.sleep(attesa)

    threading.Thread(target=giro, daemon=True).start()


if __name__ == "__main__":
    for p in (INBOX, PROP):
        os.makedirs(p, exist_ok=True)
    if not opzioni().get("dashboard_ai", True):
        print("Dashboard per l'AI: disattivata nelle opzioni", flush=True)
    elif not os.environ.get("SUPERVISOR_TOKEN"):
        print("Dashboard per l'AI: manca SUPERVISOR_TOKEN (serve homeassistant_api: true)", flush=True)
    else:
        print("Dashboard per l'AI: attiva", flush=True)
        sorveglia_dashboard()
    ThreadingHTTPServer(("127.0.0.1", 8100), H).serve_forever()
