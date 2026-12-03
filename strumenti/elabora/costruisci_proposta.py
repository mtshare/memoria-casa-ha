#!/usr/bin/env python3
"""Controlla il lavoro di Claude (cartella W) e costruisce la proposta P per il pannello.
Uso: costruisci_proposta.py W P PID RID js-yaml.js   — esce con errore (e messaggio) se qualcosa non va."""
import hashlib, json, os, re, shutil, subprocess, sys, time

W, P, PID, RID, JSYAML = sys.argv[1:6]


def esci(msg):
    print(msg)
    sys.exit(1)


def git(*a):
    return subprocess.run(["git", "-C", W, *a], capture_output=True, text=True, check=True).stdout


def sha_b(b):
    return hashlib.sha256(b).hexdigest()


try:
    es = json.load(open(os.path.join(W, "esito.json"), encoding="utf-8"))
except (OSError, ValueError) as e:
    esci(f"esito.json illeggibile: {e}")
tipo = es.get("tipo")
if tipo not in ("modifica", "domanda"):
    esci(f"tipo non valido: {tipo!r}")

# file cambiati: solo YAML già esistenti, nella cartella principale
cambiati = []
for riga in git("status", "--porcelain", "--untracked-files=all").splitlines():
    st, path = riga[:2], riga[3:].strip().strip('"')
    if path in ("esito.json", "claude.json", "claude.err", "ISTRUZIONI.md", "LEGGIMI.md", "file_esistenti.txt") or path.startswith(("risposta/", "precedente/")):
        continue
    if st.strip() != "M" or not re.fullmatch(r"[a-z0-9_-]+\.yaml", path):
        esci(f"file non ammesso modificato o creato: {path} ({st.strip()})")
    cambiati.append(path)
if tipo == "domanda":
    cambiati = []  # una domanda non cambia le schede

# YAML validi e riferimenti a foto/documenti esistenti
esistenti = set(open(os.path.join(W, "file_esistenti.txt"), encoding="utf-8").read().split("\n"))
copie_in = (es.get("copie") or []) if tipo == "modifica" else []
nuovi_dest = {c.get("a", "") for c in copie_in}
chk = subprocess.run(["node", "-e", r"""
const fs=require('fs'),y=require(process.argv[1]),dir=process.argv[2],refs=[];
for(const f of fs.readdirSync(dir).filter(f=>/^[a-z0-9_-]+\.yaml$/.test(f))){
  let d; try{d=y.load(fs.readFileSync(dir+'/'+f,'utf8'),{schema:y.CORE_SCHEMA});}catch(e){console.log('ERR '+f+': '+e.message.split('\n')[0]);process.exit(2);}
  for(const k of (d&&d.schede)||[]){for(const x of k.foto||[])refs.push('foto/'+(typeof x==='string'?x:x.file));for(const x of k.documenti||[])refs.push('documenti/'+x.file);}
}
console.log(JSON.stringify(refs));""", JSYAML, W], capture_output=True, text=True)
if chk.returncode:
    esci("YAML non valido: " + (chk.stdout + chk.stderr).strip()[:400])
mancanti = [r for r in json.loads(chk.stdout) if r not in esistenti and r not in nuovi_dest]
if mancanti:
    esci("riferimenti a file inesistenti: " + ", ".join(mancanti[:5]))

# copie degli allegati
copie = []
for c in copie_in:
    da, a = c.get("da", ""), c.get("a", "")
    src = os.path.realpath(os.path.join(W, da))
    ok_src = src.startswith(os.path.realpath(os.path.join(W, "risposta")) + os.sep) or src.startswith(os.path.realpath(os.path.join(W, "precedente")) + os.sep)
    if not ok_src or not os.path.isfile(src):
        esci(f"allegato non trovato o non ammesso: {da}")
    if not re.fullmatch(r"(foto|documenti)/[\w./ ()+,-]+", a) or ".." in a or a in esistenti:
        esci(f"destinazione non ammessa o già esistente: {a}")
    dest = os.path.join(P, "allegati", a)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if a.startswith("foto/") and a.lower().endswith((".jpg", ".jpeg")):
        # foto ridotte a 1600 px, JPEG (come le altre del pannello)
        r = subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "80", "-Z", "1600", src, "--out", dest], capture_output=True, text=True)
        if r.returncode or not os.path.isfile(dest):
            shutil.copy2(src, dest)
    else:
        shutil.copy2(src, dest)
    os.chmod(dest, 0o644)
    copie.append({"da": "allegati/" + a, "a": a})

if tipo == "modifica" and not cambiati and not copie:
    esci("nessuna modifica: Claude doveva fare una domanda")

files = []
for path in cambiati:
    base = subprocess.run(["git", "-C", W, "show", "HEAD:" + path], capture_output=True, check=True).stdout
    nuovo = open(os.path.join(W, path), "rb").read()
    open(os.path.join(P, "nuovi", path), "wb").write(nuovo)
    files.append({"path": path, "sha_base": sha_b(base), "sha_nuovo": sha_b(nuovo)})
patch = git("diff", "--", *cambiati) if cambiati else ""
open(os.path.join(P, "modifiche.patch"), "w", encoding="utf-8").write(patch)

pr = {"id": PID, "creata": time.strftime("%Y-%m-%dT%H:%M:%S"), "stato": "da_approvare", "tipo": tipo,
      "titolo": str(es.get("titolo") or "Proposta")[:120], "riassunto": str(es.get("riassunto") or "")[:6000],
      "domanda": str(es.get("domanda") or "")[:4000], "risposte": [RID], "files": files, "copie": copie,
      "diff": patch[:200000]}
json.dump(pr, open(os.path.join(P, "proposta.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"{tipo}: {len(files)} file, {len(copie)} allegati")
