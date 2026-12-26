// Builds one PDF: a contents list first, then every item, with numbered pages.
// Works in the browser and in Node. Nothing here talks to a network.
(function (root, make) {
  if (typeof module === "object") module.exports = make(require("./pdf-lib.min.js"));
  else root.Pack = make(root.PDFLib);
})(this, function (L) {
  const W = 612, H = 792, M = 54, STRIP = 30, ROW = 15;
  class PackError extends Error {}

  // The built-in PDF font covers English and French letters. Find what it can't write.
  function badLetters(font, text) {
    return [...new Set([...text].filter(c => { try { font.encodeText(c); return false; } catch { return true; } }))];
  }

  function wrap(font, size, text, width) {
    const lines = [];
    let line = "";
    for (let word of text.trim().split(/\s+/)) {
      while (font.widthOfTextAtSize(word, size) > width) {           // one very long word
        let n = word.length;
        while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), size) > width) n--;
        if (line) { lines.push(line); line = ""; }
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      const next = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(next, size) > width) { lines.push(line); line = word; } else line = next;
    }
    if (line || !lines.length) lines.push(line);
    return lines;
  }

  // Adds a blank strip below the page and writes in it, so nothing on the page gets covered.
  function stamp(page, font, text) {
    const box = page.getCropBox(), turn = ((page.getRotation().angle % 360) + 360) % 360;
    const across = turn % 180 ? box.height : box.width, k = across / W, s = STRIP * k, size = 10 * k;
    const start = (across - font.widthOfTextAtSize(text, size)) / 2, up = 10 * k;
    let { x, y, width, height } = box, at;
    if (turn === 0) { y -= s; height += s; at = [x + start, y + up]; }
    else if (turn === 90) { width += s; at = [x + width - up, y + start]; }
    else if (turn === 180) { height += s; at = [x + width - start, y + height - up]; }
    else { x -= s; width += s; at = [x + up, y + height - start]; }
    page.setMediaBox(x, y, width, height);
    page.setCropBox(x, y, width, height);
    page.drawText(text, { x: at[0], y: at[1], size, font, rotate: L.degrees(turn), color: L.rgb(0, 0, 0) });
  }

  function linkTo(doc, page, rect, target) {
    const ref = doc.context.register(doc.context.obj({
      Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], Dest: [target.ref, "Fit"] }));
    page.node.addAnnot(ref);
  }

  function bookmarks(doc, entries) {
    const ctx = doc.context, top = ctx.nextRef(), refs = entries.map(() => ctx.nextRef());
    entries.forEach(([title, page], i) => ctx.assign(refs[i], ctx.obj({
      Title: L.PDFHexString.fromText(title), Parent: top, Dest: [page.ref, "Fit"],
      ...(i ? { Prev: refs[i - 1] } : {}), ...(i < refs.length - 1 ? { Next: refs[i + 1] } : {}) })));
    ctx.assign(top, ctx.obj({ Type: "Outlines", First: refs[0], Last: refs[refs.length - 1], Count: refs.length }));
    doc.catalog.set(L.PDFName.of("Outlines"), top);
  }

  // Where to split a very tall picture, such as a long screenshot of texts. rows[y] says how busy each row of pixels is.
  // Cuts go through the quietest rows, so a message isn't sliced in half. Ordinary phone screenshots stay whole.
  function cuts(rows, width, longest = 1.9) {
    const out = [], most = Math.round(width * longest), least = Math.round(width * (longest - 0.6)), band = Math.max(2, Math.round(width / 180));
    let from = 0;
    if (rows.length <= width * 2.6) return out;
    while (rows.length - from > width * (longest + 0.2)) {
      let best = from + most, low = Infinity;
      for (let y = from + most; y >= from + least; y--) {
        let busy = 0;
        for (let i = y - band; i <= y + band; i++) busy += rows[i];
        if (busy < low) { low = busy; best = y; }
      }
      out.push(best); from = best;
    }
    return out;
  }

  // items: [{title, date, type: "pdf" | "jpg" | "png", bytes}], or parts: [bytes] for one picture over several pages
  async function build({ party = "", file = "", hearing = "", items }) {
    if (!items || !items.length) throw new PackError("Add at least one file first.");
    const doc = await L.PDFDocument.create();
    const font = await doc.embedFont(L.StandardFonts.Helvetica), bold = await doc.embedFont(L.StandardFonts.HelveticaBold);
    for (const text of [party, file, hearing, ...items.flatMap(i => [i.title, i.date || ""])]) {
      const bad = badLetters(font, text.replace(/\s/g, " "));
      if (bad.length) throw new PackError(`Please retype "${text}" without these characters: ${bad.join(" ")}`);
    }

    const groups = [];
    for (const it of items) {
      if (!it.title.trim()) throw new PackError("Every item needs a name.");
      if (it.type === "pdf") {
        let src;
        try { src = await L.PDFDocument.load(it.bytes); }
        catch (e) {
          throw new PackError(/encrypt/i.test(e.message)
            ? `"${it.title}" is locked. Open it, choose Print, then Save as PDF, and add the new copy.`
            : `"${it.title}" won't open. The file may be damaged.`);
        }
        try { src.getForm().flatten(); } catch { /* no form, or one that can stay as it is */ }
        const copied = await doc.copyPages(src, src.getPageIndices());
        if (!copied.length) throw new PackError(`"${it.title}" has no pages.`);
        groups.push(copied.map(p => () => doc.addPage(p)));
      } else {
        const group = [];
        for (const bytes of it.parts || [it.bytes]) {
          let img;
          try { img = await (it.type === "png" ? doc.embedPng(bytes) : doc.embedJpg(bytes)); }
          catch { throw new PackError(`"${it.title}" won't open as a picture.`); }
          const [w, h] = img.width > img.height * 1.1 && !(it.parts?.length > 1) ? [H, W] : [W, H];
          const k = Math.min((w - 72) / img.width, (h - 72) / img.height, 1.5);
          group.push(() => {
            const p = doc.addPage([w, h]);
            p.drawImage(img, { x: (w - img.width * k) / 2, y: (h - img.height * k) / 2, width: img.width * k, height: img.height * k });
            return p;
          });
        }
        groups.push(group);
      }
    }

    // Lay the contents out first: page numbers depend on how many pages it needs.
    const rows = items.map(it => wrap(font, 11, it.title, 270));
    const head = [party, file && `File number: ${file}`, hearing && `Hearing: ${hearing}`].filter(Boolean).flatMap(t => wrap(font, 11, t, W - 2 * M));
    const sheets = [[]];
    let left = H - 2 * M - 70 - head.length * ROW - 30;
    rows.forEach((lines, i) => {
      const need = lines.length * ROW + 9;
      if (need > left && sheets[sheets.length - 1].length) { sheets.push([]); left = H - 2 * M - 70; }
      sheets[sheets.length - 1].push(i);
      left -= need;
    });

    const contents = sheets.map(() => doc.addPage([W, H]));
    const starts = [], ends = [];
    let n = contents.length;
    const pages = groups.map((g, i) => { starts[i] = n + 1; n += g.length; ends[i] = n; return g.map(add => add()); });

    sheets.forEach((list, s) => {
      const p = contents[s], put = (t, x, y, f = font, size = 11) => p.drawText(t, { x, y, size, font: f });
      let y = H - M - 20;
      put(s ? "Contents, continued" : "Contents", M, y, bold, 24);
      y -= 28;
      if (!s) for (const t of head) { put(t, M, y); y -= ROW; }
      y -= 14;
      [["Item", M], ["Description", M + 40], ["Date", M + 325], ["Pages", M + 440]].forEach(([t, x]) => put(t, x, y, bold));
      y -= 24;
      for (const i of list) {
        const top = y + 12;
        put(String(i + 1), M, y);
        put(wrap(font, 11, items[i].date || "", 105)[0], M + 325, y);
        put(starts[i] === ends[i] ? `${starts[i]}` : `${starts[i]} to ${ends[i]}`, M + 440, y);
        for (const line of rows[i]) { put(line, M + 40, y); y -= ROW; }
        linkTo(doc, p, [M, y + ROW - 4, W - M, top], pages[i][0]);
        y -= 9;
      }
      stamp(p, font, `Page ${s + 1} of ${n}`);
    });
    pages.forEach((g, i) => g.forEach((p, j) => stamp(p, font, `Item ${i + 1}, page ${starts[i] + j} of ${n}`)));
    bookmarks(doc, [["Contents", contents[0]], ...items.map((it, i) => [`${i + 1}. ${it.title}`, pages[i][0]])]);
    doc.setTitle(["Evidence", party, file].filter(Boolean).join(", "));
    return { bytes: await doc.save(), pages: n, starts, ends };
  }
  // Text message screenshots only: no contents list, one or two columns on Letter or A4 paper.
  // pics: [[bytes, bytes], ...], one list of JPG pieces per screenshot.
  async function sheets({ pics, across = 1, paper = "letter", label = "" }) {
    if (!pics || !pics.length) throw new PackError("Add at least one screenshot first.");
    const doc = await L.PDFDocument.create(), font = await doc.embedFont(L.StandardFonts.Helvetica);
    const bad = badLetters(font, label);
    if (bad.length) throw new PackError(`Please retype the label without these characters: ${bad.join(" ")}`);
    const [w, h] = paper === "a4" ? [595, 842 - STRIP] : [W, H - STRIP], gap = 20, cell = (w - 72 - gap * (across - 1)) / across, tall = h - 60;
    const all = [];
    for (const parts of pics) for (const b of parts) all.push(await doc.embedJpg(b));
    const total = Math.ceil(all.length / across);
    for (let n = 0; n < total; n++) {
      const page = doc.addPage([w, h]);
      all.slice(n * across, (n + 1) * across).forEach((img, i) => {
        const k = Math.min(cell / img.width, tall / img.height), iw = img.width * k, ih = img.height * k;
        page.drawImage(img, { x: 36 + i * (cell + gap) + (cell - iw) / 2, y: h - 36 - ih, width: iw, height: ih });
      });
      let foot = `Page ${n + 1} of ${total}`;
      if (label) foot = wrap(font, 10, label, w - 72 - font.widthOfTextAtSize(`, ${foot}`, 10))[0] + `, ${foot.toLowerCase()}`;
      stamp(page, font, foot);
    }
    doc.setTitle(label || "Text messages");
    return { bytes: await doc.save(), pages: total };
  }
  return { build, sheets, cuts, PackError };
});
