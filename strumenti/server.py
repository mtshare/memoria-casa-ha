# Server di prova in locale: python3 server.py <app> <contenuti>  →  http://127.0.0.1:8765
# /api/ viene girato al servizio api.py (se avviato in locale su 127.0.0.1:8100 con MEMORIA_ROOT=<contenuti>).
import http.server, os, json, sys, urllib.parse, urllib.request
APP, CONT = sys.argv[1], sys.argv[2]
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, p):
        p = urllib.parse.unquote(urllib.parse.urlparse(p).path)
        if p.startswith("/contenuti/"): return os.path.join(CONT, p[len("/contenuti/"):])
        return os.path.join(APP, p.lstrip("/") or "index.html")
    def proxy(self):
        n = int(self.headers.get("Content-Length") or 0)
        req = urllib.request.Request("http://127.0.0.1:8100" + self.path, data=self.rfile.read(n) if n else None, method=self.command,
                                     headers={"Content-Type": self.headers.get("Content-Type", "application/octet-stream")})
        try: r = urllib.request.urlopen(req); code, body = r.status, r.read()
        except urllib.error.HTTPError as e: code, body = e.code, e.read()
        except OSError: code, body = 502, b'{"errore":"api.py non avviato"}'
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_POST(self): return self.proxy()
    def do_PUT(self): return self.proxy()
    def do_GET(self):
        if self.path.startswith("/api/"): return self.proxy()
        fp = self.translate_path(self.path)
        if os.path.isdir(fp) and "/contenuti/" in self.path:
            out = [{"name": e.name, "type": "directory" if e.is_dir() else "file", "size": e.stat().st_size} for e in os.scandir(fp) if not e.name.startswith(".")]
            b = json.dumps(out).encode(); self.send_response(200); self.send_header("Content-Type","application/json"); self.end_headers(); self.wfile.write(b); return
        return super().do_GET()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 8765), H).serve_forever()
