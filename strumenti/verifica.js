// Verifica i contenuti: YAML validi, id unici, documenti citati presenti, file non collegati.
const fs = require("fs"), path = require("path");
const yaml = require("./addon/memoria_casa/app/lib/js-yaml.js");
const C = process.env.MEMORIA_CONTENUTI || path.join(__dirname, "contenuti");
const load = (f) => yaml.load(fs.readFileSync(path.join(C, f), "utf8"), { schema: yaml.CORE_SCHEMA });
let err = 0, citati = new Set();
const casa = load("casa.yaml");
for (const s of casa.sezioni) {
  let sez; try { sez = load(s.file); } catch (e) { console.log("ERRORE YAML", s.file, e.message); err++; continue; }
  const ids = new Set();
  for (const k of sez.schede || []) {
    if (ids.has(k.id)) { console.log("id doppio", s.file, k.id); err++; } ids.add(k.id);
    for (const d of k.documenti || []) { citati.add(d.file); if (!fs.existsSync(path.join(C, "documenti", d.file))) { console.log("MANCA FILE", s.file, k.id, d.file); err++; } }
    for (const f of k.foto || []) { const p = typeof f === "string" ? f : f.file; if (!fs.existsSync(path.join(C, "foto", p))) { console.log("MANCA FOTO", p); err++; } }
  }
}
const tutti = []; (function giro(d, r) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith(".")) continue; e.isDirectory() ? giro(path.join(d, e.name), r + e.name + "/") : tutti.push(r + e.name); } })(path.join(C, "documenti"), "");
const liberi = tutti.filter((f) => !citati.has(f));
console.log(`${tutti.length} documenti, ${citati.size} collegati, ${liberi.length} non collegati, ${err} errori`);
if (process.argv[2] === "-v") liberi.forEach((f) => console.log("  ○", f));
process.exit(err ? 1 : 0);
