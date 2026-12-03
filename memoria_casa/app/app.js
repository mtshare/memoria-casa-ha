/* Memoria della casa — app statica. Legge i YAML da contenuti/ (= /share/memoria_casa sul Pi). */
"use strict";
const C = "contenuti/";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const md = (s) => (s ? marked.parse(String(s)) : "");
const url = (base, p) => C + base + String(p).split("/").map(encodeURIComponent).join("/");
// I documenti si aprono DENTRO il pannello: una nuova finestra nell'app di HA va nel browser esterno senza login (401).
const vedi = (base, p) => "#/doc/" + encodeURIComponent(base + p);
const oggi = new Date().toISOString().slice(0, 10);

let CASA = null, SEZ = [], TOUR = null;

async function yaml(f) {
  const r = await fetch(C + f, { cache: "no-cache" });
  if (!r.ok) throw new Error(f + ": " + r.status);
  return jsyaml.load(await r.text(), { schema: jsyaml.CORE_SCHEMA }); // date come testo
}

async function carica() {
  CASA = await yaml("casa.yaml");
  SEZ = [];
  for (const s of CASA.sezioni || []) {
    try { SEZ.push(Object.assign({ id: s.id }, await yaml(s.file))); }
    catch (e) { SEZ.push({ id: s.id, titolo: s.id, errore: e.message, schede: [] }); }
  }
  TOUR = null;
  if (CASA.tour) { try { TOUR = await yaml(CASA.tour); } catch (e) { TOUR = { errore: e.message, fasi: [] }; } }
}


/* ---------- risposte alle «cose mancanti» e proposte di Claude (api.py nell'add-on) ---------- */
let STATO = { risposte: [], proposte: [], ok: false };
async function caricaStato() {
  try {
    const r = await fetch("api/stato", { cache: "no-store" });
    STATO = r.ok ? Object.assign(await r.json(), { ok: true }) : { risposte: [], proposte: [], ok: false };
  } catch { STATO = { risposte: [], proposte: [], ok: false }; }
}
const APERTE = ["in_arrivo", "nuova", "in_lavorazione", "proposta"];
function rispostaPer(sid, kid, testo) {
  return STATO.risposte.find((r) => r.voce && APERTE.includes(r.stato) && r.voce.sezione === sid && (r.voce.scheda || "") === (kid || "") && r.voce.testo === testo);
}
const daApprovare = () => STATO.proposte.filter((p) => p.stato === "da_approvare");
function rigaManca(sid, kid, i, m, sotto) {
  const r = rispostaPer(sid, kid, m);
  const link = `#/rispondi/${encodeURIComponent(sid)}/${encodeURIComponent(kid || "-")}/${i}`;
  return `<div class="row"><span class="ic">${r ? "⏳" : "◌"}</span><span class="t">${sotto ? `<a href="${sotto[0]}" style="color:inherit"><b>${esc(m)}</b><small>${esc(sotto[1])}</small></a>` : `<b>${esc(m)}</b>`}${r ? `<small class="attesa">Risposta inviata il ${dataIt(r.creata.slice(0, 10))} · ${esc(statoRisp(r.stato))}</small>` : ""}</span>${r ? "" : `<a class="chip rispondi" href="${link}">Rispondi</a>`}</div>`;
}
function statoRisp(s) {
  return { in_arrivo: "invio non completato", nuova: "in attesa di Claude", in_lavorazione: "Claude ci sta lavorando", proposta: "proposta da approvare", integrata: "integrata", scartata: "scartata", ritirata: "ritirata", sostituita: "sostituita da una correzione", errore: "Claude non è riuscito a elaborarla (vedi log sul Mac)" }[s] || s;
}

function vRispondi(sid, kid, i) {
  let voce = null, h = "";
  if (sid) {
    const s = SEZ.find((x) => x.id === sid), k = s && kid && kid !== "-" ? (s.schede || []).find((x) => x.id === kid) : null;
    const lista = k ? k.mancano || [] : (s && s.mancano) || [];
    const t = lista[+i];
    if (!s || t === undefined) return ["Rispondi", `<p class="vuoto">Voce non trovata (forse è già stata integrata).</p>`, "#/mancano"];
    voce = { sezione: sid, scheda: k ? k.id : "", testo: t, titolo_scheda: k ? k.titolo : s.titolo };
    h += `<div class="list"><div class="row"><span class="ic">🧩</span><span class="t"><b>${esc(t)}</b><small>${esc(voce.titolo_scheda)}</small></span></div></div>`;
  } else {
    h += `<p style="color:var(--sub);margin:4px">Scrivi un'informazione nuova sulla casa (anche con foto o documenti). Claude la mette nella scheda giusta e ti chiede conferma.</p>`;
  }
  if (!STATO.ok) h += `<div class="err">Il servizio risposte non risponde: riprova più tardi.</div>`;
  h += `<form id="form-risposta" class="form" data-voce="${esc(JSON.stringify(voce))}">
    <h3>La tua risposta</h3>
    <textarea name="testo" rows="6" placeholder="${voce ? "Scrivi quello che sai. Anche «non esiste» o «non lo so» va bene." : "Es. «Il filtro della VMC l'ho cambiato il 2/12, codice …»"}"></textarea>
    <h3>Foto o documenti (facoltativi)</h3>
    <input type="file" name="file" multiple accept="image/*,application/pdf,.pdf,.dwg,.xlsx,.docx,video/*">
    <p class="nota">Le foto grandi vengono ridotte prima dell'invio. Puoi allegare più file.</p>
    <div class="azioni">
      ${voce ? `<button type="button" class="btn sec" data-rapida="Non esiste / non c'è.">Non esiste</button><button type="button" class="btn sec" data-rapida="Non lo so e non ho modo di saperlo.">Non lo so</button>` : ""}
      <button type="submit" class="btn">Invia</button>
    </div>
    <p id="esito" class="nota"></p>
  </form>`;
  return [voce ? "Rispondi" : "Aggiungi un'informazione", h, "history"];
}

async function riduciImmagine(f) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(f.type) || f.size < 1.5e6) return f;
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
    const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    return b ? new File([b], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
  } catch { return f; }
}

function collegaForm(form) {
  const esito = $("#esito"), voce = JSON.parse(form.dataset.voce || "null");
  form.querySelectorAll("[data-rapida]").forEach((b) => b.onclick = () => { form.testo.value = b.dataset.rapida; });
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const testo = form.testo.value.trim(), files = [...form.file.files];
    if (!testo && !files.length) { esito.textContent = "Scrivi qualcosa o allega un file."; return; }
    form.querySelectorAll("button").forEach((b) => b.disabled = true);
    try {
      esito.textContent = "Invio…";
      let r = await fetch("api/risposta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voce, testo, conAllegati: files.length > 0 }) });
      const ris = await r.json();
      if (!r.ok) throw new Error(ris.errore || r.status);
      for (const [n, f0] of files.entries()) {
        esito.textContent = `Preparo ${n + 1} di ${files.length}: ${f0.name}…`;
        const f = await riduciImmagine(f0);
        esito.textContent = `Invio ${n + 1} di ${files.length}: ${f.name} (${(f.size / 1e6).toFixed(1)} MB)…`;
        r = await fetch(`api/risposta/${ris.id}/allegato?nome=${encodeURIComponent(f.name)}`, { method: "PUT", body: f });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).errore || "allegato " + r.status);
      }
      r = await fetch(`api/risposta/${ris.id}/chiudi`, { method: "POST", body: "{}" });
      if (!r.ok) throw new Error("chiusura " + r.status);
      await caricaStato();
      location.hash = "#/proposte/inviata";
    } catch (e) {
      esito.innerHTML = `<span style="color:var(--bad)">Non inviato: ${esc(e.message)}</span>`;
      form.querySelectorAll("button").forEach((b) => b.disabled = false);
    }
  };
}

function righeDiff(diff) {
  return esc(diff || "").split("\n").map((l) => l.startsWith("+") && !l.startsWith("+++") ? `<ins>${l}</ins>` : l.startsWith("-") && !l.startsWith("---") ? `<del>${l}</del>` : l.startsWith("@@") ? `<i>${l}</i>` : l).join("\n");
}
function anteprima(base, nome) {
  const u = C + base + "/" + nome.split("/").map(encodeURIComponent).join("/");
  return /\.(jpe?g|png|webp|gif)$/i.test(nome) ? `<a href="${vedi("", base + "/" + nome)}"><img loading="lazy" src="${u}" alt=""><span>${esc(nome.split("/").pop())}</span></a>`
    : `<a href="${vedi("", base + "/" + nome)}"><span class="fileic">${icDoc(nome)}</span><span>${esc(nome.split("/").pop())}</span></a>`;
}

function vProposte(msg) {
  const P = STATO.proposte, R = STATO.risposte;
  let h = msg === "inviata" ? `<div class="okbox">Risposta inviata. Se è attiva l'elaborazione automatica, Claude la elabora entro una decina di minuti (serve il computer con Claude Code acceso) e qui comparirà la proposta da approvare.</div>` : "";
  if (!STATO.ok) h += `<div class="err">Il servizio risposte non risponde.</div>`;
  const da = daApprovare();
  h += `<h3>Da approvare (${da.length})</h3>`;
  h += da.length ? da.map((p) => {
    const ris = (p.risposte || []).map((id) => R.find((r) => r.id === id)).filter(Boolean);
    return `<div class="proposta" data-id="${esc(p.id)}">
      <div class="ptit">${p.tipo === "domanda" ? "❓" : "✏️"} <b>${esc(p.titolo || "Proposta")}</b><small>${dataIt((p.creata || "").slice(0, 10))}${ris[0] && ris[0].voce ? " · " + esc(ris[0].voce.titolo_scheda) : ""}</small></div>
      ${ris.map((r) => `<div class="tua"><small>La tua risposta</small>${r.voce ? `<i>${esc(r.voce.testo)}</i><br>` : ""}${esc(r.testo)}${(r.allegati || []).length ? `<div class="foto mini">${r.allegati.map((a) => anteprima("_inbox/" + r.id, a)).join("")}</div>` : ""}</div>`).join("")}
      <div class="testo">${md(p.riassunto || "")}</div>
      ${p.tipo === "domanda" ? `<div class="domanda">${md(p.domanda || "")}</div>` : ""}
      ${(p.copie || []).length ? `<small class="nota">File che verranno aggiunti:</small><div class="foto mini">${p.copie.map((c) => anteprima("_proposte/" + p.id, c.da)).join("")}</div>` : ""}
      ${p.diff ? `<details><summary>Vedi le modifiche esatte (${(p.files || []).map((f) => esc(f.path)).join(", ")})</summary><pre class="diff">${righeDiff(p.diff)}</pre></details>` : ""}
      <textarea rows="3" placeholder="${p.tipo === "domanda" ? "Rispondi alla domanda…" : "Se qualcosa non va, scrivi cosa correggere…"}"></textarea>
      <div class="azioni">
        ${p.tipo === "modifica" ? `<button class="btn" data-az="approva">Approva</button>` : ""}
        <button class="btn sec" data-az="correggi">${p.tipo === "domanda" ? "Rispondi" : "Correggi"}</button>
        <button class="btn sec rosso" data-az="scarta">Scarta</button>
      </div><p class="nota esito"></p></div>`;
  }).join("") : `<p class="vuoto" style="margin:16px">Nessuna proposta in attesa.</p>`;
  const recenti = R.filter((r) => r.stato !== "in_arrivo").slice(0, 30);
  if (recenti.length) h += `<h3>Le tue risposte</h3><div class="list">` + recenti.map((r) =>
    `<div class="row"><span class="ic">${{ integrata: "✅", scartata: "🗑️", ritirata: "↩︎", sostituita: "🔁", proposta: "📬" }[r.stato] || "⏳"}</span><span class="t"><b>${esc(r.voce ? r.voce.testo : (r.testo || "").slice(0, 90))}</b><small>${dataIt(r.creata.slice(0, 10))} · ${esc(statoRisp(r.stato))}${(r.allegati || []).length ? " · " + r.allegati.length + " allegati" : ""}</small></span>${r.stato === "nuova" ? `<button class="chip ritira" data-id="${esc(r.id)}">Ritira</button>` : ""}</div>`).join("") + `</div>`;
  h += `<p class="nota" style="margin:16px">Come funziona: rispondi a una voce di «Cosa manca» (o aggiungi un'informazione). Se è attiva l'elaborazione automatica, il computer con Claude Code controlla ogni 10 minuti, prepara una proposta di modifica e la trovi qui. Nulla cambia nelle schede finché non tocchi «Approva». Ogni modifica approvata resta nello storico e si può annullare.</p>`;
  return ["Risposte e proposte", h, "#/"];
}

function collegaProposte() {
  document.querySelectorAll(".proposta").forEach((box) => {
    const out = box.querySelector(".esito");
    box.querySelectorAll("[data-az]").forEach((b) => b.onclick = async () => {
      const az = b.dataset.az, nota = box.querySelector("textarea").value.trim();
      if (az === "correggi" && !nota) { out.textContent = "Scrivi prima cosa correggere (o la risposta)."; return; }
      if (az === "scarta" && !confirm("Scartare questa proposta? Le schede non cambiano.")) return;
      box.querySelectorAll("button").forEach((x) => x.disabled = true);
      out.textContent = az === "approva" ? "Applico…" : "Invio…";
      try {
        const p = STATO.proposte.find((x) => x.id === box.dataset.id);
        const r0 = p && STATO.risposte.find((r) => (p.risposte || []).includes(r.id));
        const r = await fetch(`api/proposta/${box.dataset.id}/${az}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nota, voce: r0 && r0.voce }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.errore || r.status);
        await carica(); await caricaStato();
        out.textContent = az === "approva" ? "Fatto: schede aggiornate." : "Fatto.";
        setTimeout(mostra, 700);
      } catch (e) {
        out.innerHTML = `<span style="color:var(--bad)">${esc(e.message)}</span>`;
        box.querySelectorAll("button").forEach((x) => x.disabled = false);
      }
    });
  });
  document.querySelectorAll(".ritira").forEach((b) => b.onclick = async () => {
    if (!confirm("Ritirare questa risposta?")) return;
    await fetch(`api/risposta/${b.dataset.id}/ritira`, { method: "POST", body: "{}" });
    await caricaStato(); mostra();
  });
}

/* ---------- utilità ---------- */
function tutteSchede() {
  const out = [];
  for (const s of SEZ) for (const k of s.schede || []) out.push({ sez: s, k });
  return out;
}
function mancanoTutti() {
  const out = [];
  for (const { sez, k } of tutteSchede()) for (const m of k.mancano || []) out.push({ sez, k, m });
  for (const s of SEZ) for (const m of s.mancano || []) out.push({ sez: s, k: null, m });
  return out;
}
function prossima(v) {
  if (v.prossima) return String(v.prossima);
  if (!v.ultima) return null;
  const m = String(v.frequenza || "").match(/ogni\s+(\d+)\s+(mes|ann)/i);
  if (!m) return null;
  const d = new Date(String(v.ultima));
  if (m[2].toLowerCase() === "mes") d.setMonth(d.getMonth() + +m[1]); else d.setFullYear(d.getFullYear() + +m[1]);
  return d.toISOString().slice(0, 10);
}
function scadenzeTutte() {
  const out = [];
  for (const { sez, k } of tutteSchede()) for (const v of k.manutenzione || []) out.push({ sez, k, v, quando: prossima(v) });
  out.sort((a, b) => (a.quando || "9999").localeCompare(b.quando || "9999"));
  return out;
}
function statoScad(q) {
  if (!q) return "";
  const d = q.length === 7 ? q + "-28" : q;
  if (d < oggi) return '<span class="badge bad">scaduta</span>';
  const giorni = (new Date(d) - new Date(oggi)) / 864e5;
  if (giorni < 90) return '<span class="badge">a breve</span>';
  return "";
}
function dataIt(q) {
  if (!q) return "";
  const [y, m, d] = String(q).split("-");
  const mesi = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
  return (d ? +d + " " : "") + (m ? mesi[+m - 1] + " " : "") + y;
}
const riga = (href, ic, t, sub, extra = "") =>
  `<a class="row" href="${href}"><span class="ic">${ic || ""}</span><span class="t"><b>${t}</b>${sub ? `<small>${sub}</small>` : ""}</span>${extra}<span class="chev">›</span></a>`;

/* ---------- viste ---------- */
function vHome() {
  const manc = mancanoTutti().length, sc = scadenzeTutte().filter((x) => x.quando && x.quando.slice(0, 10) < "9999");
  const urgenti = sc.filter((x) => statoScad(x.quando)).length;
  let h = `<div class="hero"><h2>${esc(CASA.titolo)}</h2><p>${esc(CASA.sottotitolo || "")}</p></div>`;
  h += `<div class="grid">` + SEZ.map((s) => `<a class="tile" href="#/s/${s.id}">
      <span class="ic" style="background:${esc(s.colore || "#8e8e93")}">${esc(s.icona || "")}</span>
      <b>${esc(s.titolo)}</b><small>${esc(s.descrizione || "")}</small>
      <span class="n">${(s.schede || []).length ? (s.schede.length + " schede") : ""}${s.errore ? " ⚠️ errore" : ""}</span></a>`).join("") + `</div>`;
  h += `<h3>Da tenere d'occhio</h3><div class="list">`
    + riga("#/scadenze", "🗓️", "Scadenze e manutenzioni", "Controlli, garanzie, promemoria", urgenti ? `<span class="badge bad">${urgenti}</span>` : "")
    + (daApprovare().length ? riga("#/proposte", "📬", "Proposte da approvare", "Claude ha preparato delle modifiche dalle tue risposte", `<span class="badge bad">${daApprovare().length}</span>`) : "")
    + riga("#/mancano", "🧩", "Cosa manca", "Informazioni e documenti da recuperare: tocca «Rispondi»", `<span class="badge">${manc}</span>`)
    + riga("#/rispondi", "✍️", "Aggiungi un'informazione", "Testo, foto o documenti: Claude li mette nella scheda giusta")
    + riga("#/proposte", "🗃️", "Risposte e proposte", "Cosa hai inviato e cosa è stato integrato")
    + riga("#/documenti", "🗂️", "Tutti i documenti", "Elenco completo dei file")
    + (TOUR ? riga("#/tour", "🌐", TOUR.titolo || "Tour 360°", (TOUR.fasi || []).map((f) => f.titolo).join(" · ")) : "") + `</div>`;
  if (CASA.dati) h += `<h3>La casa</h3><div class="list kv">` + Object.entries(CASA.dati).map(([a, b]) => `<div>${esc(a)}</div><div>${esc(b)}</div>`).join("") + `</div>`;
  if (CASA.storia) h += `<h3>Storia</h3><div class="testo">${md(CASA.storia)}</div>`;
  if (CASA.collegamenti) h += `<h3>In Home Assistant</h3><div class="list">` + CASA.collegamenti.map((l) =>
    `<a class="row" href="${esc(l.url)}" target="_top"><span class="ic">↗︎</span><span class="t"><b>${esc(l.titolo)}</b></span><span class="chev">›</span></a>`).join("") + `</div>`;
  h += `<p class="vuoto"><small>Aggiornato il ${dataIt(CASA.aggiornato)}</small></p>`;
  return ["Memoria della casa", h, false];
}

function vSezione(id) {
  const s = SEZ.find((x) => x.id === id);
  if (!s) return ["Non trovata", `<p class="vuoto">Sezione inesistente.</p>`, true];
  let h = s.errore ? `<div class="err">Errore nel file della sezione: ${esc(s.errore)}</div>` : "";
  if (s.descrizione) h += `<p style="color:var(--sub);margin:4px 4px 12px">${esc(s.descrizione)}</p>`;
  if ((s.schede || []).length) h += `<div class="list">` + s.schede.map((k) =>
    riga(`#/s/${s.id}/${k.id}`, esc(k.icona), esc(k.titolo), esc(k.sottotitolo || ""), (k.mancano || []).length ? `<span class="badge">${k.mancano.length}</span>` : "")).join("") + `</div>`;
  if (s.cronologia) h += `<h3>Cronologia</h3><div class="list tl">` + s.cronologia.map((c) =>
    `<div class="row"><span class="ic">${esc(dataIt(c.data))}</span><span class="t"><b>${esc(c.lavoro)}</b><small>${esc(c.ditta)}</small></span></div>`).join("") + `</div>`;
  if (s.ditte) h += `<h3>Ditte e professionisti</h3><div class="list">` + s.ditte.map((d) =>
    `<div class="row"><span class="t"><b>${esc(d.nome)}${d.referente ? " · " + esc(d.referente) : ""}</b><small>${esc(d.cosa || "")}${d.contatti ? "<br>" + linkContatti(d.contatti) : ""}</small></span></div>`).join("") + `</div>`;
  if (s.mancano) h += listaMancano(s.mancano, s.id, null);
  return [s.titolo, h, true];
}
function linkContatti(t) {
  return esc(t).replace(/(\+?\d[\d ]{7,}\d)/g, (n) => `<a href="tel:${n.replace(/ /g, "")}">${n}</a>`)
    .replace(/([\w.+-]+@[\w-]+\.[\w.]+)/g, '<a href="mailto:$1">$1</a>');
}
function listaMancano(arr, sid, kid) {
  return `<h3>Cosa manca</h3><div class="list manca">` + arr.map((m, i) => rigaManca(sid, kid, i, m)).join("") + `</div>`;
}

function vScheda(sid, kid) {
  const s = SEZ.find((x) => x.id === sid), k = s && (s.schede || []).find((x) => x.id === kid);
  if (!k) return ["Non trovata", `<p class="vuoto">Scheda inesistente.</p>`, true];
  let h = "";
  if (k.sottotitolo) h += `<p style="color:var(--sub);margin:2px 4px 10px;font-size:17px">${esc(k.sottotitolo)}</p>`;
  const chips = [["Dove", k.dove], ["Quando", k.quando], ["Chi", k.chi]].filter((x) => x[1]);
  if (chips.length) h += `<div class="meta">` + chips.map(([a, b]) => `<span class="chip">${a}: <b>${esc(b)}</b></span>`).join("") + `</div>`;
  if (k.dati) h += `<h3>Dati</h3><div class="list kv">` + Object.entries(k.dati).map(([a, b]) => `<div>${esc(a)}</div><div>${esc(b)}</div>`).join("") + `</div>`;
  if (k.testo) h += `<h3>Note</h3><div class="testo">${md(k.testo)}</div>`;
  if (k.foto && k.foto.length) h += `<h3>Foto</h3><div class="foto">` + k.foto.map((f) => {
    const p = typeof f === "string" ? { file: f } : f;
    return `<a href="${vedi("foto/", p.file)}/${encodeURIComponent(sid + "~" + kid)}"><img loading="lazy" src="${url("foto/", p.file)}" alt=""><span>${esc(p.titolo || "")}</span></a>`;
  }).join("") + `</div>`;
  if (k.documenti) h += `<h3>Documenti</h3><div class="list">` + k.documenti.map((d) =>
    `<a class="row" href="${vedi("documenti/", d.file)}"><span class="ic">${icDoc(d.file)}</span><span class="t"><b>${esc(d.titolo)}</b><small>${esc(d.file.split("/").pop())}</small></span><span class="chev">›</span></a>`).join("") + `</div>`;
  if (k.link) h += `<h3>In Home Assistant</h3><div class="list">` + k.link.map((l) =>
    `<a class="row" href="${esc(l.url)}" target="_top"><span class="ic">↗︎</span><span class="t"><b>${esc(l.titolo)}</b></span><span class="chev">›</span></a>`).join("") + `</div>`;
  if (k.manutenzione) h += `<h3>Manutenzione e scadenze</h3><div class="list">` + k.manutenzione.map((v) => rigaScad(v, prossima(v))).join("") + `</div>`;
  if (k.mancano) h += listaMancano(k.mancano, sid, kid);
  return [k.titolo, h, `#/s/${sid}`];
}
function icDoc(f) {
  const e = f.split(".").pop().toLowerCase();
  return { pdf: "📕", jpg: "🖼️", jpeg: "🖼️", png: "🖼️", mp4: "🎞️", dwg: "📐", xlsx: "📊" }[e] || "📄";
}
function rigaScad(v, q, dove) {
  const sub = [v.frequenza, v.ultima ? "ultima: " + dataIt(v.ultima) : "", q ? "prossima: " + dataIt(q) : "", v.note].filter(Boolean).map(esc).join(" · ");
  return `<div class="row"><span class="ic">🗓️</span><span class="t"><b>${esc(v.cosa)}</b><small>${dove ? dove + " · " : ""}${sub}</small></span>${statoScad(q)}</div>`;
}

function vScadenze() {
  const sc = scadenzeTutte();
  let h = `<div class="list">` + sc.map((x) => `<a href="#/s/${x.sez.id}/${x.k.id}" style="color:inherit">${rigaScad(x.v, x.quando, esc(x.k.titolo))}</a>`).join("") + `</div>`;
  return ["Scadenze e manutenzioni", h || `<p class="vuoto">Nessuna scadenza.</p>`, true];
}

function vMancano() {
  const tutti = mancanoTutti();
  let h = `<p style="color:var(--sub);margin:4px">${tutti.length} cose da recuperare o confermare. Tocca una voce per aprire la scheda, o «Rispondi» per scrivere quello che sai (anche con foto).</p>`;
  for (const s of SEZ) {
    const qui = tutti.filter((x) => x.sez === s);
    if (!qui.length) continue;
    h += `<h3>${esc(s.titolo)}</h3><div class="list manca">` + qui.map((x) =>
      rigaManca(s.id, x.k && x.k.id, (x.k ? x.k.mancano : s.mancano).indexOf(x.m), x.m, [x.k ? `#/s/${s.id}/${x.k.id}` : `#/s/${s.id}`, x.k ? x.k.titolo : s.titolo])).join("") + `</div>`;
  }
  return ["Cosa manca", h, true];
}

async function vDocumenti() {
  const usati = new Map();
  for (const { sez, k } of tutteSchede()) for (const d of k.documenti || []) usati.set(d.file, { sez, k, d });
  const files = [];
  async function giro(rel) {
    const r = await fetch(C + "documenti/" + rel.split("/").map(encodeURIComponent).join("/"), { cache: "no-cache" });
    if (!r.ok) return;
    for (const e of await r.json()) {
      if (e.type === "directory") await giro(rel + e.name + "/");
      else files.push({ p: rel + e.name, size: e.size });
    }
  }
  try { await giro(""); } catch (e) { return ["Tutti i documenti", `<div class="err">Elenco non disponibile: ${esc(e.message)}</div>`, true]; }
  const cartelle = {};
  for (const f of files) { const c = f.p.includes("/") ? f.p.slice(0, f.p.lastIndexOf("/")) : "(radice)"; (cartelle[c] = cartelle[c] || []).push(f); }
  let h = `<p style="color:var(--sub);margin:4px">${files.length} file. I documenti non collegati a nessuna scheda sono segnati con ○.</p>`;
  for (const c of Object.keys(cartelle).sort()) {
    h += `<h3>${esc(c)}</h3><div class="list">` + cartelle[c].sort((a, b) => a.p.localeCompare(b.p)).map((f) => {
      const u = usati.get(f.p), nome = f.p.split("/").pop();
      return `<a class="row" href="${vedi("documenti/", f.p)}"><span class="ic">${icDoc(f.p)}</span><span class="t"><b>${esc(nome)}</b><small>${u ? esc(u.k.titolo) : "○ non collegato"} · ${(f.size / 1048576).toFixed(1)} MB</small></span><span class="chev">›</span></a>`;
    }).join("") + `</div>`;
  }
  const mancanti = [...usati.keys()].filter((p) => !files.some((f) => f.p === p));
  if (mancanti.length) h = `<div class="err">File citati nelle schede ma non presenti:<br>${mancanti.map(esc).join("<br>")}</div>` + h;
  return ["Tutti i documenti", h, true];
}

function vCerca(q) {
  const ql = q.toLowerCase(), hl = (t) => esc(t).replace(new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi"), "<mark>$1</mark>");
  const res = [];
  for (const { sez, k } of tutteSchede()) {
    const testo = JSON.stringify(k).toLowerCase();
    if (testo.includes(ql)) {
      let snip = "";
      for (const [a, b] of Object.entries(k.dati || {})) if ((a + " " + b).toLowerCase().includes(ql)) { snip = a + ": " + b; break; }
      res.push(riga(`#/s/${sez.id}/${k.id}`, esc(k.icona), hl(k.titolo), snip ? hl(snip) : esc(sez.titolo)));
    }
  }
  for (const s of SEZ) for (const d of s.ditte || []) if (JSON.stringify(d).toLowerCase().includes(ql)) res.push(riga(`#/s/${s.id}`, "👷", hl(d.nome), hl(d.cosa || "")));
  return [`Cerca «${q}»`, res.length ? `<div class="list">${res.join("")}</div>` : `<p class="vuoto">Nessun risultato.</p>`, true];
}

/* ---------- visore documenti ---------- */
function vDoc(rel, ctx) {
  let indietro = "history";
  const nome = rel.split("/").pop(), src = C + rel.split("/").map(encodeURIComponent).join("/");
  const e = nome.split(".").pop().toLowerCase();
  let h = `<div class="meta"><span class="chip">${esc(rel.replace(/^documenti\//, ""))}</span><a class="chip" href="${src}" download="${esc(nome)}">⬇︎ Scarica</a></div>`;
  if (e === "pdf") h += `<div id="pdf" data-src="${esc(src)}"><p class="vuoto">Apro il PDF…</p></div>`;
  else if (["jpg", "jpeg", "png", "gif", "webp"].includes(e)) {
    // foto di una scheda: didascalia e frecce per scorrere le altre foto della stessa scheda
    let gal = null, i = -1;
    const [cs, ck] = (ctx || "").split("~");
    const elenco = tutteSchede().sort((a, b) => (b.sez.id === cs && b.k.id === ck) - (a.sez.id === cs && a.k.id === ck));
    if (rel.startsWith("foto/")) for (const { sez, k } of elenco) {
      const l = (k.foto || []).map((f) => (typeof f === "string" ? { file: f } : f));
      const j = l.findIndex((f) => "foto/" + f.file === rel);
      if (j >= 0) { gal = l; i = j; indietro = `#/s/${sez.id}/${k.id}`; break; }
    }
    if (gal && gal[i].titolo) h += `<p class="didascalia">${esc(gal[i].titolo)}</p>`;
    if (gal && gal.length > 1) {
      const vai = (d) => vedi("foto/", gal[(i + d + gal.length) % gal.length].file) + (ctx ? "/" + encodeURIComponent(ctx) : "");
      h += `<div class="meta naviga"><a class="chip" href="${vai(-1)}">‹ Precedente</a><span class="chip">${i + 1} di ${gal.length}</span><a class="chip" href="${vai(1)}">Successiva ›</a></div>`;
    }
    h += `<img class="doc-img" src="${src}" alt="">`;
  }
  else if (["mp4", "mov", "webm"].includes(e)) h += `<video class="doc-img" src="${src}" controls playsinline></video>`;
  else h += `<p class="vuoto">Questo tipo di file (.${esc(e)}) non si può mostrare qui: usa «Scarica».${e === "dwg" ? "<br>I DWG si aprono con AutoCAD o un visualizzatore DWG." : ""}</p>`;
  return [nome, h, indietro];
}
let pdfCorrente = 0;
async function mostraPdf(box) {
  const mio = ++pdfCorrente;
  try {
    const pdfjs = await import("./lib/pdfjs/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("lib/pdfjs/pdf.worker.min.mjs", location.href).href;
    const doc = await pdfjs.getDocument({ url: new URL(box.dataset.src, location.href).href }).promise;
    if (mio !== pdfCorrente) return;
    box.innerHTML = `<p class="pdfinfo">${doc.numPages} ${doc.numPages === 1 ? "pagina" : "pagine"}</p>`;
    const largh = Math.min(box.clientWidth || 800, 1200), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const io = new IntersectionObserver((voci) => {
      for (const v of voci) if (v.isIntersecting) { io.unobserve(v.target); disegna(v.target); }
    }, { rootMargin: "600px 0px" });
    async function disegna(div) {
      const pag = await doc.getPage(+div.dataset.n), vp0 = pag.getViewport({ scale: 1 });
      const vp = pag.getViewport({ scale: (largh / vp0.width) * dpr });
      const cv = document.createElement("canvas");
      cv.width = vp.width; cv.height = vp.height;
      await pag.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
      div.innerHTML = ""; div.appendChild(cv);
    }
    const prima = await doc.getPage(1), r = prima.getViewport({ scale: 1 });
    for (let n = 1; n <= doc.numPages; n++) {
      const d = document.createElement("div");
      d.className = "pdfpag"; d.dataset.n = n; d.style.aspectRatio = r.width + " / " + r.height;
      box.appendChild(d); io.observe(d);
    }
  } catch (e) {
    box.innerHTML = `<div class="err">Non riesco ad aprire il PDF (${esc(e.message || e)}). Prova con «Scarica».</div>`;
  }
}

/* ---------- tour 360° ---------- */
const scenaFile = (f, id) => C + "tour/" + f + "/" + id + ".jpg";
const scenaMini = (f, id) => C + "tour/mini/" + f + "_" + id + ".jpg";
function vTour(fid, sid) {
  if (!TOUR) throw new Error("Tour non configurato");
  if (TOUR.errore) throw new Error("tour.yaml: " + TOUR.errore);
  const fase = (TOUR.fasi || []).find((f) => f.id === fid);
  if (!fase || !sid) {
    let h = TOUR.descrizione ? `<div class="testo">${md(TOUR.descrizione)}</div>` : "";
    for (const f of TOUR.fasi || []) {
      h += `<h3>${esc(f.titolo)}${f.data ? ` <small>· ${dataIt(f.data)}</small>` : ""}</h3>` + (f.descrizione ? `<p class="sub">${esc(f.descrizione)}</p>` : "");
      h += `<div class="foto tour-mini">` + f.scene.map((x) => `<a href="#/tour/${f.id}/${x.id}"><img src="${scenaMini(f.id, x.id)}" alt="" loading="lazy"><span>${esc(x.titolo)}</span></a>`).join("") + `</div>`;
    }
    return [TOUR.titolo || "Tour 360°", h, true];
  }
  const sc = fase.scene.find((x) => x.id === sid);
  if (!sc) throw new Error("Stanza non trovata: " + sid);
  const altre = (TOUR.fasi || []).filter((f) => f.id !== fid && f.scene.some((x) => x.id === sid));
  let h = `<div id="pano" data-fase="${esc(fid)}" data-scena="${esc(sid)}"></div>`;
  h += `<div class="meta"><span class="chip">${esc(fase.titolo)} · ${dataIt(fase.data)}</span>`
    + altre.map((f) => `<a class="chip" href="#/tour/${f.id}/${sid}">↔︎ ${esc(f.titolo)}</a>`).join("")
    + `<button class="chip" id="pos" type="button">📍 Posizione</button></div><p class="sub" id="posout" hidden></p>`;
  if (sc.note) h += `<div class="testo">${md(sc.note)}</div>`;
  h += `<h3>Altre stanze</h3><div class="foto tour-mini">` + fase.scene.filter((x) => x.id !== sid).map((x) =>
    `<a href="#/tour/${fid}/${x.id}"><img src="${scenaMini(fid, x.id)}" alt="" loading="lazy"><span>${esc(x.titolo)}</span></a>`).join("") + `</div>`;
  h += `<p class="vuoto"><small>Trascina per guardarti intorno, pizzica o usa la rotella per lo zoom. ⛶ in basso a destra per lo schermo intero.</small></p>`;
  return [sc.titolo, h, "#/tour"];
}
let viewer = null;
async function avviaTour(box) {
  const fase = TOUR.fasi.find((f) => f.id === box.dataset.fase), sc = fase.scene.find((x) => x.id === box.dataset.scena);
  let cur = sc; const altraFase = TOUR.fasi.find((f) => f.id !== fase.id && f.scene.some((x) => x.id === sc.id));
  const vaiA = (d) => {
    const i = fase.scene.indexOf(cur), n = fase.scene[(i + d + fase.scene.length) % fase.scene.length];
    if (viewer && viewer.isFullscreenEnabled()) { // a schermo intero si resta nel visore: cambia solo la foto
      viewer.setPanorama(scenaFile(fase.id, n.id), { caption: n.titolo, transition: 600 }).then(() => history.replaceState(null, "", `#/tour/${fase.id}/${n.id}`));
      cur = n; return;
    }
    location.hash = `#/tour/${fase.id}/${n.id}`;
  };
  try {
    const [{ Viewer }, { MarkersPlugin }] = await Promise.all([import("./lib/psv/psv-core.js"), import("./lib/psv/psv-markers.js")]);
    if (!box.isConnected) return;
    viewer = new Viewer({
      container: box, panorama: scenaFile(fase.id, sc.id), caption: sc.titolo, lang: { zoomIn: "Zoom +", zoomOut: "Zoom −", fullscreen: "Schermo intero", loadError: "Foto non caricata" },
      defaultYaw: (sc.yaw || 0) + "deg", defaultZoomLvl: 0, navbar: [
        { id: "prec", title: "Stanza precedente", content: "◀︎", className: "tour-btn", onClick: () => vaiA(-1) },
        { id: "succ", title: "Stanza successiva", content: "▶︎", className: "tour-btn", onClick: () => vaiA(1) },
        ...(altraFase ? [{ id: "fase", title: "Stessa stanza: " + altraFase.titolo, content: "↔︎", className: "tour-btn", onClick: () => { location.hash = `#/tour/${altraFase.id}/${sc.id}`; } }] : []),
        "zoom", "caption", "fullscreen"], touchmoveTwoFingers: false, mousewheelCtrlKey: false,
      plugins: [[MarkersPlugin, { markers: (sc.link || []).map((l, i) => {
        const dest = fase.scene.find((x) => x.id === l.scena);
        return { id: "l" + i, position: { yaw: l.yaw + "deg", pitch: (l.pitch ?? -10) + "deg" }, html: `<span class="tour-freccia">➜ ${esc(l.titolo || (dest && dest.titolo) || l.scena)}</span>`, anchor: "center center", data: { scena: l.scena } };
      }) }]],
    });
    viewer.getPlugin(MarkersPlugin).addEventListener("select-marker", ({ marker }) => { location.hash = `#/tour/${fase.id}/${marker.data.scena}`; });
    const out = document.getElementById("posout"), btn = document.getElementById("pos");
    let attivo = false;
    btn.onclick = () => { attivo = !attivo; out.hidden = !attivo; out.textContent = "Tocca un punto della foto (per esempio una porta) per leggerne la posizione."; };
    viewer.addEventListener("click", ({ data }) => {
      if (!attivo) return;
      const g = (r) => Math.round((r * 180) / Math.PI);
      out.textContent = `scena: ${sc.id} · yaw: ${g(data.yaw)} · pitch: ${g(data.pitch)}`;
    });
  } catch (e) { box.innerHTML = `<div class="err">Non riesco ad aprire il visore 360° (${esc(e.message || e)}).</div>`; }
}

/* ---------- router ---------- */
async function mostra() {
  const q = $("#cerca").value.trim();
  const parti = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  let v;
  try {
    if (q.length > 1) v = vCerca(q);
    else if (parti[0] === "s" && parti[2]) v = vScheda(parti[1], parti[2]);
    else if (parti[0] === "s") v = vSezione(parti[1]);
    else if (parti[0] === "scadenze") v = vScadenze();
    else if (parti[0] === "mancano") v = vMancano();
    else if (parti[0] === "documenti") v = await vDocumenti();
    else if (parti[0] === "doc" && parti[1]) v = vDoc(parti[1], parti[2]);
    else if (parti[0] === "tour") v = vTour(parti[1], parti[2]);
    else if (parti[0] === "rispondi") v = vRispondi(parti[1], parti[2], parti[3]);
    else if (parti[0] === "proposte") { await caricaStato(); v = vProposte(parti[1]); }
    else v = vHome();
  } catch (e) { v = ["Errore", `<div class="err">${esc(e.message)}</div>`, true]; }
  const [t, h, back] = v;
  if (viewer) { try { viewer.destroy(); } catch {} viewer = null; }
  $("#titolo").textContent = t;
  $("#app").innerHTML = h;
  const b = $("#back");
  b.hidden = !back;
  b.href = typeof back === "string" && back !== "history" ? back : "#/";
  b.onclick = back === "history" && history.length > 1 ? (ev) => { ev.preventDefault(); history.back(); } : null;
  const pdf = document.getElementById("pdf");
  if (pdf) mostraPdf(pdf);
  const pano = document.getElementById("pano");
  if (pano) avviaTour(pano);
  const form = document.getElementById("form-risposta");
  if (form) collegaForm(form);
  if (document.querySelector(".proposta, .ritira")) collegaProposte();
  if (!q) window.scrollTo(0, 0);
}

addEventListener("hashchange", () => { $("#cerca").value = ""; mostra(); });
$("#cerca").addEventListener("input", mostra);
carica().then(caricaStato).then(mostra).catch((e) => {
  $("#app").innerHTML = `<div class="err">Non riesco a leggere i contenuti (${esc(e.message)}).<br>Controlla che esista <code>/share/memoria_casa/casa.yaml</code>.</div>`;
});
