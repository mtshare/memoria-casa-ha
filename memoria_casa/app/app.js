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
  return `<div class="row"><span class="t"><b>${esc(m)}</b>${sotto ? `<small><a href="${sotto[0]}">${esc(sotto[1])}</a></small>` : ""}${r ? `<small class="attesa">Risposta inviata il ${dataIt(r.creata.slice(0, 10))} · ${esc(statoRisp(r.stato))}</small>` : ""}</span>${r ? "" : `<a class="pill blue" href="${link}">Rispondi</a>`}</div>`;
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
    const dom = form.dataset.domanda, scritto = form.testo.value.trim(), files = [...form.file.files];
    const testo = dom && scritto ? `Domanda: ${dom}\n${scritto}` : scritto;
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
function dataIt(q) {
  if (!q) return "";
  const [y, m, d] = String(q).split("-");
  const mesi = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
  return (d ? +d + " " : "") + (m ? mesi[+m - 1] + " " : "") + y;
}

/* ---------- icone (linee semplici, stile SF Symbols) ---------- */
const ICO = {
  casa: '<path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6.5H9V21H4.5a1 1 0 0 1-1-1z"/>',
  cerca: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  scadenze: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  dafare: '<path d="M10 6.5h10M10 12h10M10 17.5h10"/><path d="m3.5 6.5 1.5 1.5 2.5-3M3.5 12l1.5 1.5 2.5-3M3.5 17.5l1.5 1.5 2.5-3"/>',
  doc: '<path d="M6.5 3h7.5l4.5 4.5V21h-12z"/><path d="M14 3v4.5h4.5"/>',
  tour: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3.3 3 13.7 0 17M12 3.5c-3 3.3-3 13.7 0 17"/>',
  piu: '<path d="M12 5v14M5 12h14"/>',
};
const svg = (n, c = "") => `<svg class="sym ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICO[n]}</svg>`;
const quadrato = (emoji, colore) => `<span class="sq" style="--c:${esc(colore || "#8e8e93")}">${esc(emoji || "•")}</span>`;
const colSez = (s) => s.colore || "#8e8e93";

/* riga di lista in stile Impostazioni */
const riga = (href, ic, t, sub, extra = "") =>
  `<a class="row" href="${href}">${ic ? `<span class="ic">${ic}</span>` : ""}<span class="t"><b>${t}</b>${sub ? `<small>${sub}</small>` : ""}</span>${extra}<span class="chev"></span></a>`;
const gruppo = (titolo, corpo, cls = "") => `<section class="grp ${cls}">${titolo ? `<h3>${titolo}</h3>` : ""}<div class="list">${corpo}</div></section>`;

function giorniDa(q) {
  if (!q) return null;
  const d = q.length === 7 ? q + "-28" : q;
  return Math.round((new Date(d) - new Date(oggi)) / 864e5);
}
function quando(q) {
  const g = giorniDa(q);
  if (g === null) return "";
  if (g < 0) return g > -60 ? `scaduta da ${-g} giorni` : `scaduta da ${Math.round(-g / 30)} mesi`;
  if (g === 0) return "oggi";
  if (g < 60) return `tra ${g} giorni`;
  if (g < 730) return `tra ${Math.round(g / 30)} mesi`;
  return `tra ${Math.round(g / 365)} anni`;
}
function statoScad(q) {
  const g = giorniDa(q);
  if (g === null) return "";
  if (g < 0) return '<span class="pill bad">Scaduta</span>';
  if (g < 90) return '<span class="pill warn">A breve</span>';
  return "";
}

/* ---------- Casa ---------- */
function suggerimenti() {
  if (Array.isArray(CASA.domande) && CASA.domande.length) return CASA.domande.slice(0, 8).map(String);
  return tutteSchede().slice(0, 6).map(({ k }) => k.titolo); // senza «domande» in casa.yaml: i titoli delle prime schede
}
function vHome() {
  const manc = mancanoTutti().length, da = daApprovare().length;
  const sc = scadenzeTutte().filter((x) => x.quando);
  const pross = sc.find((x) => giorniDa(x.quando) >= 0) || sc[0];
  const scadute = sc.filter((x) => giorniDa(x.quando) < 0).length;
  let h = CASA.sottotitolo ? `<p class="lead">${esc(CASA.sottotitolo)}</p>` : "";
  h += `<a class="campo" href="#/cerca">${svg("cerca")}<span>Chiedi o cerca: «misure dell'isola»</span></a>`;
  h += `<div class="sugg">` + suggerimenti().map((q) => `<a href="#/cerca/${encodeURIComponent(q)}">${esc(q)}</a>`).join("") + `</div>`;
  h += `<div class="widgets">`;
  h += `<a class="w" href="#/scadenze"><span class="wt" style="color:var(--red)">${svg("scadenze")} Scadenze</span>`
    + (pross ? `<b class="wbig">${esc(quando(pross.quando))}</b><span class="ws">${esc(pross.v.cosa)} · ${esc(pross.k.titolo)}</span>` : `<b class="wbig">Nessuna</b>`)
    + (scadute ? `<span class="wbadge">${scadute} scadute</span>` : "") + `</a>`;
  h += `<a class="w" href="#/dafare"><span class="wt" style="color:var(--orange)">${svg("dafare")} Da fare</span>`
    + `<b class="wbig">${manc}</b><span class="ws">${da ? `<b style="color:var(--blue)">${da} da approvare</b> · ` : ""}informazioni da completare</span></a>`;
  if (TOUR && !TOUR.errore) {
    const f = TOUR.fasi[0], s = f && f.scene[0];
    h += `<a class="w foto-w" href="#/tour" style="background-image:url('${s ? scenaMini(f.id, s.id) : ""}')"><span class="wt">${svg("tour")} Tour 360°</span><span class="ws">${(TOUR.fasi || []).reduce((n, f) => n + f.scene.length, 0)} foto immersive</span></a>`;
  }
  const ndoc = new Set(tutteSchede().flatMap(({ k }) => (k.documenti || []).map((d) => d.file))).size;
  h += `<a class="w" href="#/documenti"><span class="wt" style="color:var(--indigo)">${svg("doc")} Documenti</span><b class="wbig">${ndoc}</b><span class="ws">manuali, progetti, certificati</span></a>`;
  h += `</div>`;
  h += gruppo("Categorie", SEZ.map((s) => riga(`#/s/${s.id}`, quadrato(s.icona, colSez(s)), esc(s.titolo), "", `<span class="val">${(s.schede || []).length || ""}${s.errore ? " ⚠️" : ""}</span>`)).join(""));
  if (CASA.dati) h += gruppo("La casa", Object.entries(CASA.dati).map(([a, b]) => info(a, b)).join(""));
  if (CASA.storia) h += `<section class="grp"><h3>Storia</h3><div class="testo">${md(CASA.storia)}</div></section>`;
  if (CASA.collegamenti) h += gruppo("In Home Assistant", CASA.collegamenti.map((l) =>
    `<a class="row" href="${esc(l.url)}" target="_top"><span class="t"><b>${esc(l.titolo)}</b></span><span class="ext">↗︎</span></a>`).join(""));
  if (CASA.aggiornato) h += `<p class="piede">Aggiornato il ${dataIt(CASA.aggiornato)}</p>`;
  return [CASA.titolo || "Casa", h, null];
}

/* riga «info» in stile Contatti: etichetta piccola sopra, valore sotto (selezionabile) */
function info(a, b, r) {
  return `<div class="info"${r ? ` data-r="${esc(r)}"` : ""}><span class="lab">${esc(a)}</span><span class="val">${linkContatti(String(b ?? ""))}</span></div>`;
}

/* ---------- Sezione ---------- */
function vSezione(id) {
  const s = SEZ.find((x) => x.id === id);
  if (!s) return ["Non trovata", `<p class="vuoto">Sezione inesistente.</p>`, true];
  let h = s.errore ? `<div class="err">Errore nel file della sezione: ${esc(s.errore)}</div>` : "";
  if (s.descrizione) h += `<p class="lead">${esc(s.descrizione)}</p>`;
  if ((s.schede || []).length) h += gruppo("", s.schede.map((k) =>
    riga(`#/s/${s.id}/${k.id}`, quadrato(k.icona, colSez(s)), esc(k.titolo), esc(k.sottotitolo || ""), (k.mancano || []).length ? `<span class="pill warn" title="informazioni mancanti">${k.mancano.length}</span>` : "")).join(""));
  if (s.cronologia) h += gruppo("Cronologia", s.cronologia.map((c) =>
    `<div class="row tl"><span class="data">${esc(dataIt(c.data))}</span><span class="t"><b>${esc(c.lavoro)}</b><small>${esc(c.ditta)}</small></span></div>`).join(""));
  if (s.ditte) h += gruppo("Ditte e professionisti", s.ditte.map((d) =>
    `<div class="row"><span class="t"><b>${esc(d.nome)}</b><small>${[d.referente, d.cosa].filter(Boolean).map(esc).join(" · ")}${d.contatti ? `<br>${linkContatti(d.contatti)}` : ""}</small></span></div>`).join(""));
  if (s.mancano) h += listaMancano(s.mancano, s.id, null);
  return [s.titolo, h, { href: "#/", label: "Casa" }];
}
function linkContatti(t) {
  return esc(t).replace(/(\+?\d[\d ]{7,}\d)/g, (n) => `<a href="tel:${n.replace(/ /g, "")}">${n}</a>`)
    .replace(/([\w.+-]+@[\w-]+\.[\w.]+)/g, '<a href="mailto:$1">$1</a>');
}
function listaMancano(arr, sid, kid) {
  return gruppo("Da completare", arr.map((m, i) => rigaManca(sid, kid, i, m)).join(""), "manca");
}

/* ---------- Scheda ---------- */
function vScheda(sid, kid, evid) {
  const s = SEZ.find((x) => x.id === sid), k = s && (s.schede || []).find((x) => x.id === kid);
  if (!k) return ["Non trovata", `<p class="vuoto">Scheda inesistente.</p>`, true];
  let h = `<div class="testa">${quadrato(k.icona, colSez(s))}<div>${k.sottotitolo ? `<p>${esc(k.sottotitolo)}</p>` : ""}</div></div>`;
  const base = [["Dove", k.dove, "dove"], ["Quando", k.quando, "quando"], ["Chi", k.chi, "chi"]].filter((x) => x[1]);
  if (base.length) h += gruppo("", base.map(([a, b, r]) => info(a, b, r)).join(""));
  if (k.dati) h += gruppo("Dati", Object.entries(k.dati).map(([a, b]) => info(a, b, "d:" + a)).join(""));
  if (k.testo) h += `<section class="grp" data-r="testo"><h3>Note</h3><div class="testo">${md(k.testo)}</div></section>`;
  if (k.foto && k.foto.length) h += `<section class="grp"><h3>Foto <span class="n">${k.foto.length}</span></h3><div class="foto">` + k.foto.map((f) => {
    const p = typeof f === "string" ? { file: f } : f;
    return `<a href="${vedi("foto/", p.file)}/${encodeURIComponent(sid + "~" + kid)}" title="${esc(p.titolo || "")}"><img loading="lazy" src="${url("foto/", p.file)}" alt="${esc(p.titolo || "")}"></a>`;
  }).join("") + `</div></section>`;
  if (k.documenti) h += gruppo("Documenti", k.documenti.map((d) =>
    riga(vedi("documenti/", d.file), `<span class="docic">${esc(estensione(d.file))}</span>`, esc(d.titolo), esc(d.file.split("/").pop()))).join(""));
  if (k.manutenzione) h += gruppo("Manutenzione", k.manutenzione.map((v) => rigaScad(v, prossima(v))).join(""));
  if (k.link) h += gruppo("In Home Assistant", k.link.map((l) =>
    `<a class="row" href="${esc(l.url)}" target="_top"><span class="t"><b>${esc(l.titolo)}</b></span><span class="ext">↗︎</span></a>`).join(""));
  if (k.mancano) h += listaMancano(k.mancano, sid, kid);
  return [k.titolo, h, { href: `#/s/${sid}`, label: s.titolo }, { evid }];
}
const estensione = (f) => (f.split(".").pop() || "").toUpperCase().slice(0, 4);
function icDoc(f) {
  const e = f.split(".").pop().toLowerCase();
  return { pdf: "📕", jpg: "🖼️", jpeg: "🖼️", png: "🖼️", mp4: "🎞️", dwg: "📐", xlsx: "📊" }[e] || "📄";
}
function rigaScad(v, q, dove) {
  const sub = [dove, v.frequenza, v.ultima ? "ultima " + dataIt(v.ultima) : ""].filter(Boolean).map(esc).join(" · ");
  return `<div class="row scad"><span class="t"><b>${esc(v.cosa)}</b><small>${sub}</small>${v.note ? `<small class="nota2">${esc(v.note)}</small>` : ""}</span><span class="quando">${q ? `<b>${esc(quando(q))}</b><small>${esc(dataIt(q))}</small>` : `<small>senza data</small>`}${statoScad(q)}</span></div>`;
}

/* ---------- Scadenze ---------- */
function vScadenze() {
  const sc = scadenzeTutte();
  const gruppi = [["Scadute", (x) => x.quando && giorniDa(x.quando) < 0], ["Nei prossimi 3 mesi", (x) => x.quando && giorniDa(x.quando) >= 0 && giorniDa(x.quando) < 90],
    ["Più avanti", (x) => x.quando && giorniDa(x.quando) >= 90], ["Senza data", (x) => !x.quando]];
  let h = "";
  for (const [t, f] of gruppi) {
    const l = sc.filter(f);
    if (l.length) h += gruppo(t, l.map((x) => `<a href="#/s/${x.sez.id}/${x.k.id}" class="plain">${rigaScad(x.v, x.quando, x.k.titolo)}</a>`).join(""));
  }
  return ["Scadenze", h || `<p class="vuoto">Nessuna scadenza.</p>`, null];
}

/* ---------- Da fare (cosa manca + proposte) ---------- */
function vDaFare() {
  const tutti = mancanoTutti(), da = daApprovare();
  let h = `<div class="azioni-top">`
    + `<a class="btn" href="#/rispondi">${svg("piu")} Aggiungi un'informazione</a>`
    + `<a class="btn sec" href="#/proposte">Risposte e proposte${da.length ? ` <span class="pill blue">${da.length}</span>` : ""}</a></div>`;
  if (da.length) h += gruppo("Da approvare", da.map((p) => riga("#/proposte", `<span class="sq" style="--c:#0a84ff">${p.tipo === "domanda" ? "?" : "✎"}</span>`, esc(p.titolo || "Proposta"), dataIt((p.creata || "").slice(0, 10)))).join(""));
  h += `<p class="lead">${tutti.length} informazioni da completare. Tocca «Rispondi» e scrivi quello che sai, anche con una foto.</p>`;
  for (const s of SEZ) {
    const qui = tutti.filter((x) => x.sez === s);
    if (!qui.length) continue;
    h += gruppo(esc(s.titolo), qui.map((x) =>
      rigaManca(s.id, x.k && x.k.id, (x.k ? x.k.mancano : s.mancano).indexOf(x.m), x.m, [x.k ? `#/s/${s.id}/${x.k.id}` : `#/s/${s.id}`, x.k ? x.k.titolo : s.titolo])).join(""), "manca");
  }
  return ["Da fare", h, null];
}

/* ---------- Cerca e rispondi (stile Spotlight) ---------- */
const VUOTE = new Set(("che chi cosa come dove quando quale quali quanto quanta quanti quante perche ha hanno ho hai e è era sono sei siamo c ce ci si mi ti " +
  "il lo la i gli le l un uno una un di del dello della dei degli delle d a al allo alla ai agli alle da dal dalla dai in nel nello nella nei negli nelle " +
  "con su sul sulla per tra fra o ed ma non sai dimmi dammi trova cerca casa nostra nostro mio mia " +
  "dell nell sull all dall quell coll tutt " +
  "va vanno deve devono devo serve servono fa fanno posso puo bisogna ogni volta volte qual quel quella quello questo questa sono").split(" "));
const INTENTI = {
  misura: /^(dimension|misur|grand|larg|lung|alt[aeoi]$|altezz|profond|spess|ingombr|metri|cm|mm)/,
  data: /^(quand|data|anno|giorno|mese|scadenz)/,
  chi: /^(chi|ditta|install|posat|montat|fatt[oa]|fornit|azienda|impres|tecnic)/,
  modello: /^(modell|marca|tipo|codic)/,
  colore: /^(color|tinta|ncs|ral)$/,
};
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, " ");
const radice = (w) => (w.length > 3 ? w.replace(/[aeiou]$/, "") : w);
function parole(s) { return norm(s).split(/[^a-z0-9]+/).filter(Boolean); }
function analizza(q) {
  const tutte = parole(q), intenti = new Set(), chiavi = [], dimens = [];
  for (const w of tutte) {
    let intento = null;
    for (const [n, re] of Object.entries(INTENTI)) if (re.test(w)) intento = n;
    if (intento === "misura" && /^(lung|larg|alt|prof|spess)/.test(w)) dimens.push(w.slice(0, 4));
    if (intento) { intenti.add(intento); if (intento === "colore") chiavi.push(radice(w)); continue; }
    if (!VUOTE.has(w) && w.length > 1) chiavi.push(radice(w));
  }
  return { intenti, chiavi: [...new Set(chiavi)], dimens };
}
const RE_MISURA = /\d+([.,]\d+)?\s*(×|x)\s*\d+|\d+([.,]\d+)?\s*(cm|mm|m|m²|m³|metri|kg)\b/i;
const RE_DATA = /\b(19|20)\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/;
const RE_COD = /\b[A-Z]{2,}[A-Z0-9]*-?[A-Z]*\d+[A-Z0-9-]*\b/; // codici prodotto: PUHZ-SW100VAA, ERST20C
let INDICE = null;
function indice() {
  if (INDICE) return INDICE;
  const out = [], add = (o) => { o.t = new Set(parole(o.testo + " " + (o.lab || "")).map(radice)); o.ctx = new Set(parole(o.contesto).map(radice)); o.tit = new Set(parole(o.titolo || "").map(radice)); out.push(o); };
  for (const { sez, k } of tutteSchede()) {
    const titolo = k.titolo, ctx = `${titolo} ${k.sottotitolo || ""} ${sez.titolo}`, href = `#/s/${sez.id}/${k.id}`, fonte = `${sez.titolo} › ${k.titolo}`, ic = quadrato(k.icona, colSez(sez));
    add({ tipo: "scheda", testo: k.titolo + " " + (k.sottotitolo || ""), contesto: ctx, titolo, href, fonte, ic, k, sez });
    for (const [lab, val, r] of [["Dove", k.dove, "dove"], ["Quando", k.quando, "quando"], ["Chi", k.chi, "chi"]]) if (val) add({ tipo: "dato", lab, val: String(val), testo: String(val), contesto: ctx, titolo, href: href + "/" + encodeURIComponent(r), fonte, ic, campo: r });
    for (const [lab, val] of Object.entries(k.dati || {})) add({ tipo: "dato", lab, val: String(val), testo: String(val), contesto: ctx, titolo, href: href + "/" + encodeURIComponent("d:" + lab), fonte, ic });
    for (const fr of String(k.testo || "").replace(/\*\*/g, "").split(/\n+|(?<=[.;])\s+(?=[A-ZÀ-Ü«])/)) if (fr.trim().length > 3) add({ tipo: "testo", testo: fr.replace(/^[-*]\s*/, "").trim(), contesto: ctx, titolo, href: href + "/testo", fonte, ic });
    for (const v of k.manutenzione || []) add({ tipo: "scad", lab: v.cosa, val: [quando(prossima(v)), v.frequenza].filter(Boolean).join(" · "), testo: `${v.cosa} ${v.frequenza || ""} ${v.note || ""}`, contesto: ctx + " manutenzione scadenza", titolo, href, fonte, ic, q: prossima(v) });
    for (const d of k.documenti || []) add({ tipo: "doc", testo: d.titolo, contesto: ctx, titolo, href: vedi("documenti/", d.file), fonte, ic: `<span class="docic">${esc(estensione(d.file))}</span>` });
    for (const f of k.foto || []) if (typeof f !== "string" && f.titolo) add({ tipo: "foto", testo: f.titolo, contesto: ctx, titolo, href: vedi("foto/", f.file) + "/" + encodeURIComponent(sez.id + "~" + k.id), fonte, img: url("foto/", f.file) });
    (k.mancano || []).forEach((m, i) => add({ tipo: "manca", testo: m, contesto: ctx, titolo, href: `#/rispondi/${sez.id}/${k.id}/${i}`, fonte, ic }));
  }
  for (const s of SEZ) {
    for (const d of s.ditte || []) add({ tipo: "ditta", lab: d.nome, val: [d.cosa, d.referente, d.contatti].filter(Boolean).join(" · "), testo: `${d.nome} ${d.cosa || ""} ${d.referente || ""}`, contesto: s.titolo + " ditta", href: `#/s/${s.id}`, fonte: s.titolo, ic: quadrato("👷", colSez(s)) });
    for (const c of s.cronologia || []) add({ tipo: "lavoro", lab: c.lavoro, val: `${dataIt(c.data)} · ${c.ditta}`, testo: `${c.lavoro} ${c.ditta}`, contesto: s.titolo + " lavori", href: `#/s/${s.id}`, fonte: s.titolo, ic: quadrato("🛠️", colSez(s)), data: c.data });
    (s.mancano || []).forEach((m, i) => add({ tipo: "manca", testo: m, contesto: s.titolo, href: `#/rispondi/${s.id}/-/${i}`, fonte: s.titolo }));
  }
  return (INDICE = out);
}
function cerca(q) {
  const { intenti, chiavi, dimens } = analizza(q);
  if (!chiavi.length) return { intenti, chiavi, voci: [] };
  const voci = [], n = chiavi.length;
  for (const e of indice()) {
    let inT = 0, inTit = 0, inC = 0;
    for (const c of chiavi) { if (e.t.has(c)) inT++; else if (e.tit.has(c)) inTit++; else if (e.ctx.has(c)) inC++; }
    if (!inT && !((inTit || inC) && ["scheda", "dato", "scad"].includes(e.tipo))) continue;
    const cop = (inT + inTit + inC) / n, tutte = cop === 1, quasi = tutte || (n >= 3 && cop >= 2 / 3);
    // le parole nel titolo della scheda («isola», «cucina») contano più di una menzione qualsiasi nel testo
    let p = inT * 3 + inTit * 4 + inC + (tutte ? 4 : quasi ? 2 : 0);
    const v = e.val || e.testo;
    if (intenti.has("misura")) p += RE_MISURA.test(v) ? 4 + (dimens.some((d) => norm(v + " " + (e.lab || "")).includes(d)) ? 3 : 0) : -2;
    if (intenti.has("data")) p += RE_DATA.test(v) || e.q || e.data || e.tipo === "scad" || e.campo === "quando" ? 3 : -1;
    if (intenti.has("chi")) p += CHI(e) ? 5 : -1;
    if (intenti.has("modello")) p += RE_COD.test(v) ? 4 + (/^(unita|macchina|modello|marca)/.test(norm(e.lab || "")) ? 1 : 0) : -1;
    if (e.tipo === "dato") p += 1;
    if (e.tipo === "manca") p -= 1;
    voci.push({ e, p, tutte, quasi, inT, inTit });
  }
  voci.sort((a, b) => b.p - a.p);
  return { intenti, chiavi, voci };
}
const CHI = (e) => e.campo === "chi" || e.tipo === "ditta" || /^(chi|ditta|installat|posat|fornit)/i.test(norm(e.lab || ""));
function evidenzia(t, chiavi) {
  return esc(t).replace(/[A-Za-zÀ-ÿ0-9]+/g, (w) => (chiavi.includes(radice(norm(w))) ? `<mark>${w}</mark>` : w));
}
function risultati(q) {
  q = q.trim();
  if (q.length < 2) {
    return `<div class="sugg grande">` + suggerimenti().map((s) => `<a href="#/cerca/${encodeURIComponent(s)}">${esc(s)}</a>`).join("") + `</div>`
      + `<p class="nota" style="text-align:center">Fai una domanda come la faresti a voce: «che dimensione ha l'isola?», «chi ha posato il parquet?», «quando scade il controllo della caldaia?»</p>`;
  }
  const { intenti, chiavi, voci } = cerca(q);
  const domanda = intenti.size > 0 || /\?$/.test(q) || parole(q).length > 2;
  // risposte: dati o frasi che coprono le parole chiave (in sé o nel titolo della scheda) e soddisfano l'intento
  const ok = (v) => v.quasi && (v.inT || v.inTit || intenti.size) && ["dato", "testo", "scad", "ditta", "lavoro"].includes(v.e.tipo) && v.p > 0
    && (!intenti.has("misura") || RE_MISURA.test(v.e.val || v.e.testo))
    && (!intenti.has("chi") || CHI(v.e))
    && (!intenti.has("data") || RE_DATA.test(v.e.val || v.e.testo) || v.e.q || v.e.data || v.e.tipo === "scad");
  const buone = domanda ? voci.filter(ok) : [];
  const top = buone.filter((v) => v.p === (buone[0] || {}).p).slice(0, 3);
  const mancante = voci.find((v) => v.e.tipo === "manca" && v.quasi);
  let h = "";
  if (top.length === 1) {
    const e = top[0].e;
    h += `<a class="risposta" href="${e.href}"><span class="rl">${e.lab ? esc(e.lab) : "Dalla scheda"}</span>`
      + `<span class="rv">${evidenzia(e.val || e.testo, chiavi)}</span><span class="rf">${e.ic || ""}${esc(e.fonte)}<span class="chev"></span></span></a>`;
  } else if (top.length) {
    h += `<div class="risposta multi">` + top.map(({ e }) => `<a href="${e.href}"><span class="rl">${e.lab ? esc(e.lab) : "Dalla scheda"}</span>`
      + `<span class="rv">${evidenzia(e.val || e.testo, chiavi)}</span><span class="rf">${e.ic || ""}${esc(e.fonte)}<span class="chev"></span></span></a>`).join("") + `</div>`;
  } else if (domanda) {
    h += `<div class="risposta nonso"><span class="rl">Non lo so ancora</span><span class="rv piccolo">Nella memoria della casa non ${intenti.has("misura") ? "ho trovato questa misura" : "c'è ancora una risposta a questa domanda"}.</span>`
      + (mancante ? `<span class="rv piccolo">È già tra le cose da completare: «${esc(mancante.e.testo)}».</span><a class="btn" href="${mancante.e.href}">Rispondi</a>`
        : `<a class="btn" href="#/aggiungi/${encodeURIComponent(q)}">${svg("piu")} Aggiungi la risposta</a>`)
      + `<span class="nota">Scrivi quello che sai, anche con una foto: Claude lo mette nella scheda giusta e ti chiede conferma.</span></div>`;
  }
  const resto = voci.filter((v) => !top.some((t) => t.e === v.e));
  const per = (tipi) => resto.filter((v) => tipi.includes(v.e.tipo)).slice(0, 8);
  const schede = [], viste = new Set();
  for (const v of resto) if (v.e.k && !viste.has(v.e.href.split("/").slice(0, 4).join("/")) && schede.length < 6) { viste.add(v.e.href.split("/").slice(0, 4).join("/")); schede.push(v); }
  const r = (v) => riga(v.e.href, v.e.ic || "", evidenzia(v.e.lab || v.e.testo, chiavi), v.e.lab ? evidenzia(v.e.val || "", chiavi) + ` · ${esc(v.e.fonte)}` : esc(v.e.fonte));
  const dati = per(["dato", "testo", "scad", "ditta", "lavoro"]);
  const gS = schede.length ? gruppo("Schede", schede.map((v) => riga(`#/s/${v.e.sez.id}/${v.e.k.id}`, quadrato(v.e.k.icona, colSez(v.e.sez)), evidenzia(v.e.k.titolo, chiavi), esc(v.e.sez.titolo))).join("")) : "";
  if (!domanda) h += gS;
  if (dati.length) h += gruppo(top.length ? "Altre informazioni" : "Informazioni", dati.map(r).join(""));
  if (domanda) h += gS;
  const docs = per(["doc"]);
  if (docs.length) h += gruppo("Documenti", docs.map(r).join(""));
  const foto = per(["foto"]);
  if (foto.length) h += `<section class="grp"><h3>Foto</h3><div class="foto">` + foto.map((v) => `<a href="${v.e.href}" title="${esc(v.e.testo)}"><img loading="lazy" src="${v.e.img}" alt=""></a>`).join("") + `</div></section>`;
  const manca = per(["manca"]);
  if (manca.length) h += gruppo("Da completare", manca.map((v) => riga(v.e.href, "", evidenzia(v.e.testo, chiavi), esc(v.e.fonte), `<span class="pill warn">Rispondi</span>`)).join(""), "manca");
  if (!h) h = `<p class="vuoto">Nessun risultato per «${esc(q)}».</p>`;
  return h;
}
function vCerca(q) {
  q = q || "";
  const h = `<label class="campo vero">${svg("cerca")}<input id="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="Chiedi o cerca" value="${esc(q)}"></label><div id="ris">${risultati(q)}</div>`;
  return ["Cerca", h, null, { cerca: true }];
}

/* ---------- aggiungi una risposta a una domanda libera ---------- */
function vAggiungi(domanda) {
  const [t, h, b] = vRispondi();
  return [t, `<div class="risposta nonso"><span class="rl">Domanda</span><span class="rv piccolo">${esc(domanda)}</span></div>` + h.replace('id="form-risposta"', `id="form-risposta" data-domanda="${esc(domanda)}"`), b];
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
      return `<a class="row" href="${vedi("documenti/", f.p)}"><span class="ic">${icDoc(f.p)}</span><span class="t"><b>${esc(nome)}</b><small>${u ? esc(u.k.titolo) : "○ non collegato"} · ${(f.size / 1048576).toFixed(1)} MB</small></span><span class="chev"></span></a>`;
    }).join("") + `</div>`;
  }
  const mancanti = [...usati.keys()].filter((p) => !files.some((f) => f.p === p));
  if (mancanti.length) h = `<div class="err">File citati nelle schede ma non presenti:<br>${mancanti.map(esc).join("<br>")}</div>` + h;
  return ["Tutti i documenti", h, true];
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

/* ---------- navigazione: titolo grande, barra in alto, tab in basso ---------- */
const TAB = { "": "casa", s: "casa", doc: "casa", tour: "casa", documenti: "casa", cerca: "cerca", scadenze: "scadenze",
  dafare: "dafare", mancano: "dafare", rispondi: "dafare", proposte: "dafare", aggiungi: "dafare" };
function tabbar(attiva) {
  const n = mancanoTutti().length, da = daApprovare().length;
  const t = (id, href, ic, lab, badge) => `<a href="${href}" class="${attiva === id ? "on" : ""}">${svg(ic)}${badge ? `<i>${badge}</i>` : ""}<span>${lab}</span></a>`;
  return t("casa", "#/", "casa", "Casa") + t("cerca", "#/cerca", "cerca", "Cerca") + t("scadenze", "#/scadenze", "scadenze", "Scadenze")
    + t("dafare", "#/dafare", "dafare", "Da fare", da || (n > 99 ? "99+" : n) || "");
}
function indietro(back) {
  if (!back) return null;
  if (typeof back === "object") return back;
  if (back === "history") return { history: true, label: "Indietro" };
  if (back === true) return { href: "#/", label: "Casa" };
  return { href: back, label: "Indietro" };
}
async function mostra() {
  const parti = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  let v;
  try {
    if (parti[0] === "s" && parti[2]) v = vScheda(parti[1], parti[2], parti[3]);
    else if (parti[0] === "s") v = vSezione(parti[1]);
    else if (parti[0] === "cerca") v = vCerca(parti.slice(1).join("/"));
    else if (parti[0] === "scadenze") v = vScadenze();
    else if (parti[0] === "dafare" || parti[0] === "mancano") v = vDaFare();
    else if (parti[0] === "documenti") v = await vDocumenti();
    else if (parti[0] === "doc" && parti[1]) v = vDoc(parti[1], parti[2]);
    else if (parti[0] === "tour") v = vTour(parti[1], parti[2]);
    else if (parti[0] === "rispondi") v = vRispondi(parti[1], parti[2], parti[3]);
    else if (parti[0] === "aggiungi") v = vAggiungi(parti.slice(1).join("/"));
    else if (parti[0] === "proposte") { await caricaStato(); v = vProposte(parti[1]); }
    else v = vHome();
  } catch (e) { v = ["Errore", `<div class="err">${esc(e.message)}</div>`, true]; }
  const [t, h, back, opz = {}] = v;
  if (viewer) { try { viewer.destroy(); } catch {} viewer = null; }
  const b = indietro(back), bt = $("#back");
  bt.hidden = !b;
  if (b) {
    bt.querySelector("span").textContent = b.label.length > 14 ? "Indietro" : b.label;
    bt.href = b.href || "#/";
    bt.onclick = b.history && history.length > 1 ? (ev) => { ev.preventDefault(); history.back(); } : null;
  }
  $("#titolo").textContent = t;
  document.title = t + " · Memoria della casa";
  $("#app").innerHTML = `<h1 class="grande">${esc(t)}</h1>` + h;
  $("#tab").innerHTML = tabbar(TAB[parti[0] || ""] || "casa");
  const pdf = document.getElementById("pdf");
  if (pdf) mostraPdf(pdf);
  const pano = document.getElementById("pano");
  if (pano) avviaTour(pano);
  const form = document.getElementById("form-risposta");
  if (form) collegaForm(form);
  if (document.querySelector(".proposta, .ritira")) collegaProposte();
  window.scrollTo(0, 0);
  if (opz.cerca) {
    const inp = $("#q"), ris = $("#ris");
    inp.oninput = () => { ris.innerHTML = risultati(inp.value); history.replaceState(null, "", "#/cerca" + (inp.value.trim() ? "/" + encodeURIComponent(inp.value.trim()) : "")); };
    if (!inp.value) inp.focus();
  }
  if (opz.evid) {
    const el = [...document.querySelectorAll("[data-r]")].find((x) => x.dataset.r === opz.evid);
    if (el) { el.classList.add("evid"); el.scrollIntoView({ block: "center" }); }
  }
  aggiornaTesta();
}
function aggiornaTesta() {
  const g = document.querySelector("h1.grande");
  document.body.classList.toggle("scorso", !g || g.getBoundingClientRect().bottom < 56);
}
addEventListener("scroll", aggiornaTesta, { passive: true });
addEventListener("hashchange", mostra);
carica().then(caricaStato).then(mostra).catch((e) => {
  $("#app").innerHTML = `<div class="err">Non riesco a leggere i contenuti (${esc(e.message)}).<br>Controlla che esista <code>/share/memoria_casa/casa.yaml</code>.</div>`;
});
