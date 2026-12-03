// Genera MANCANO.md dalle voci "mancano" dei YAML (la stessa lista della pagina «Cosa manca» dell'app).
const fs = require("fs"), path = require("path"), yaml = require("./addon/memoria_casa/app/lib/js-yaml.js");
const C = process.env.MEMORIA_CONTENUTI || path.join(__dirname, "contenuti"), load = (f) => yaml.load(fs.readFileSync(path.join(C, f), "utf8"), { schema: yaml.CORE_SCHEMA });
let out = "# Cosa manca — Memoria della casa\n\nGenerato da `node mancano.js` il " + new Date().toISOString().slice(0, 10) + ". Stessa lista della pagina «Cosa manca» dell'app.\n";
let n = 0;
for (const s of load("casa.yaml").sezioni) {
  const sez = load(s.file); let blocco = "";
  for (const k of sez.schede || []) for (const m of k.mancano || []) { blocco += `- **${k.titolo}** — ${m}\n`; n++; }
  for (const m of sez.mancano || []) { blocco += `- ${m}\n`; n++; }
  if (blocco) out += `\n## ${sez.titolo}\n\n${blocco}`;
}
fs.writeFileSync(path.join(__dirname, "MANCANO.md"), out.replace("Generato", `${n} voci. Generato`));
console.log(n, "voci");
