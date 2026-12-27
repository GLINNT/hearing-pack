"use strict";
const $ = id => document.getElementById(id), shots = [];
let old = null, saved = false;
// The button waits while files load or a PDF is being made, so nobody saves a file with something missing.
let edits = 0, loading = 0, working = false;
function ready() { $("go").disabled = working || loading > 0; $("go").textContent = working ? "Working" : loading ? "Loading your files" : "Make the PDF"; }
const CHANGED = "Something changed while the file was being made, so press the button again.";
const say = (box, text, bad) => { const p = document.createElement("p"); p.textContent = text; p.className = bad ? "bad" : ""; box.replaceChildren(...(text ? [p] : [])); };
// Half a page is narrow and tall, so long screenshots are cut into longer pieces when two go side by side.
const read = (f, across) => readPhoto(f, 2200, 0.88, across === 2 ? 2.5 : 1.9);
const clear = () => { edits++; saved = false; $("done").replaceChildren(); if (old) { URL.revokeObjectURL(old); old = null; } };

async function add(files) {
  const failed = [];
  // Most phones put a number or the time in the name, so sort by it. Random names (long codes) stay in the order they were picked.
  const code = /[0-9a-f]{8}-[0-9a-f]{4}-/i;
  if (files.every(f => /\d/.test(f.name) && !code.test(f.name))) files.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  loading++; clear(); ready();
  for (const f of files) {
    say($("say"), `Reading ${f.name}`);
    try { const across = Number($("across").value); shots.push({ name: f.name.replace(/\.[^.]+$/, ""), file: f, across, parts: await read(f, across) }); } catch { failed.push(f.name); }
  }
  loading--;
  draw(); ready();
  say($("say"), failed.length ? `Couldn't open ${failed.join(", ")}. Use screenshots or photos: PNG, JPG or HEIC.` : "", true);
}

function draw(focus) {
  clear();
  $("list").replaceChildren(...shots.map((s, i) => {
    const li = document.createElement("li"), name = document.createElement("span"), tools = document.createElement("div");
    name.textContent = s.name + (s.parts.length > 1 ? ", long, gets split between messages" : "");
    const tool = (sign, what, off, run) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = sign; b.disabled = off; b.dataset.k = i + sign;
      b.setAttribute("aria-label", `${what} ${s.name}`); b.onclick = run;
      return b;
    };
    const move = d => () => { shots.splice(i + d, 0, shots.splice(i, 1)[0]); draw(i + d + (d < 0 ? "↑" : "↓")); };
    tools.className = "tools";
    tools.append(tool("↑", "Move up", !i, move(-1)), tool("↓", "Move down", i === shots.length - 1, move(1)), tool("✕", "Remove", false, () => { shots.splice(i, 1); draw(); $("pick").focus(); }));
    li.append(name, tools);
    return li;
  }));
  if (focus) (document.querySelector(`[data-k="${focus}"]:not(:disabled)`) || document.querySelector(`[data-k^="${parseInt(focus)}"]:not(:disabled)`))?.focus();
}

async function make() {
  clear();
  const mine = edits;
  working = true; ready();
  await new Promise(r => setTimeout(r, 30));
  try {
    const across = Number($("across").value);
    for (const s of shots) if (s.parts.length > 1 && s.across !== across) { s.parts = await read(s.file, across); s.across = across; }
    const out = await Pack.sheets({ pics: shots.map(s => s.parts), across, paper: $("paper").value, label: $("label").value.trim() });
    if (mine !== edits) throw new Pack.PackError(CHANGED);
    old = URL.createObjectURL(new Blob([out.bytes], { type: "application/pdf" }));
    say($("done"), `Ready: ${out.pages} ${out.pages === 1 ? "page" : "pages"}, ${out.bytes.length < 1e5 ? "under 0.1" : (out.bytes.length / 1e6).toFixed(1)} MB`);
    const a = document.createElement("a"), p = document.createElement("p");
    a.href = old; a.download = "Text messages.pdf"; a.className = "get"; a.textContent = "Save the PDF"; a.onclick = () => { saved = true; };
    p.textContent = "Open it and check every page before you print or send it.";
    $("done").append(p, a);
  } catch (e) {
    say($("done"), e instanceof Pack.PackError ? e.message : "Something went wrong making the file. Try fewer screenshots.", true);
    if (!(e instanceof Pack.PackError)) console.error(e);
  }
  working = false; ready();
}

$("pick").onchange = async e => { const files = [...e.target.files]; e.target.value = ""; await add(files); };
for (const t of ["dragover", "dragleave", "drop"]) $("drop").addEventListener(t, e => { e.preventDefault(); $("drop").classList.toggle("over", t === "dragover"); });
$("drop").addEventListener("drop", e => add([...e.dataTransfer.files]));
for (const id of ["across", "paper", "label"]) $(id).oninput = clear;
if (!/^(en|fr|es)-(US|CA|MX)$/i.test(navigator.language)) $("paper").value = "a4";
$("go").onclick = make;
// Nothing is kept on the device, so ask before the page closes with work that isn't saved.
addEventListener("beforeunload", e => { if (shots.length && !saved) e.preventDefault(); });
