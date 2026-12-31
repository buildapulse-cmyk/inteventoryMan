/* Reads and writes plain Excel (.xlsx) files. An .xlsx is a zip of small XML pages, so no outside library is needed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Xlsx = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PKG = 'http://schemas.openxmlformats.org/package/2006/';
  const esc = (v) => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const unesc = (v) => v.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => (e[0] === '#'
    ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()]));

  /* ---- zip ---- */
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {
    const parts = [], dir = []; let at = 0;
    const put = (list, size, fill) => { const b = new Uint8Array(size); fill(new DataView(b.buffer)); list.push(b); return size; };
    for (const [name, text] of files) {
      const n = enc.encode(name), data = enc.encode(text), crc = crc32(data), start = at;
      const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 33, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, n.length, true); };
      at += put(parts, 30, (v) => { v.setUint32(0, 0x04034b50, true); common(v, 4); });
      parts.push(n, data); at += n.length + data.length;
      put(dir, 46, (v) => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); common(v, 6); v.setUint32(42, start, true); });
      dir.push(n);
    }
    const size = dir.reduce((s, b) => s + b.length, 0);
    put(dir, 22, (v) => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true); });
    const out = new Uint8Array(at + size + 22); let o = 0;
    for (const b of [...parts, ...dir]) { out.set(b, o); o += b.length; }
    return out;
  }
  async function unzip(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map();
    let end = bytes.length - 22;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('Not a zip file');
    let p = v.getUint32(end + 16, true);
    for (let i = v.getUint16(end + 10, true); i > 0; i--) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Damaged zip file');
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      files.set(name, async () => {
        const raw = bytes.slice(from, from + size);
        if (method === 0) return dec.decode(raw);
        if (method !== 8) throw new Error('Unknown compression');
        return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      });
      p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return files;
  }

  /* ---- workbook ---- */
  const colName = (i) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const colIndex = (s) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const STYLE = { text: 0, head: 1, money: 2, int: 3, date: 4 };

  /* sheets: [{ name, cols: [{ title, type, width, hidden }], rows: [[value]] }] -> bytes of an .xlsx */
  function write(sheets) {
    const cell = (v, r, c, style) => {
      if (v === null || v === undefined || v === '') return '';
      const ref = `r="${colName(c)}${r}" s="${style}"`;
      return typeof v === 'number' ? `<c ${ref}><v>${v}</v></c>` : `<c ${ref} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    };
    const page = ({ cols, rows }) => `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 14}" customWidth="1"${c.hidden ? ' hidden="1"' : ''}/>`).join('')}</cols><sheetData><row r="1">${cols.map((c, i) => cell(c.title, 1, i, STYLE.head)).join('')}</row>${rows.map((row, n) => `<row r="${n + 2}">${row.map((v, i) => cell(v, n + 2, i, STYLE[cols[i].type || 'text'])).join('')}</row>`).join('')}</sheetData></worksheet>`;
    return zip([
      ['[Content_Types].xml', `${HEAD}<Types xmlns="${PKG}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${HEAD}<Relationships xmlns="${PKG}relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${PKG}relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="d mmm yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1D4FC4"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">${[[0, 0, 0], [0, 1, 2], [4, 0, 0], [3, 0, 0], [164, 0, 0]].map(([n, f, b]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${b}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>`).join('')}</cellXfs></styleSheet>`],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, page(s)]),
    ]);
  }

  const attr = (tag, name) => { const m = tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`)); return m ? unesc(m[1]) : undefined; };
  const texts = (xml) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unesc(m[1])).join('');

  /* bytes of an .xlsx -> { sheetName: [[value]] }, also after Excel has saved it again */
  async function read(bytes) {
    const files = await unzip(bytes), get = async (n) => (files.has(n) ? files.get(n)() : '');
    const shared = [...(await get('xl/sharedStrings.xml')).matchAll(/<si\s*\/>|<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1] || ''));
    const targets = new Map([...(await get('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\s([^>]*)>/g)].map((m) => [attr(m[1], 'Id'), attr(m[1], 'Target')]));
    const out = Object.create(null);
    for (const [, tag] of (await get('xl/workbook.xml')).matchAll(/<sheet\s([^>]*)>/g)) {
      const target = targets.get(attr(tag, 'r:id')) || '';
      const xml = await get(target.startsWith('/') ? target.slice(1) : 'xl/' + target), rows = [];
      for (const [, r, body] of xml.matchAll(/<row\s([^>]*[^/>])>([\s\S]*?)<\/row>/g)) {
        const row = [];
        for (const [, a, inner = ''] of body.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const type = attr(a, 't'), raw = inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1];
          row[colIndex(attr(a, 'r').replace(/\d/g, ''))] = type === 'inlineStr' ? texts(inner) : raw === undefined ? undefined
            : type === 's' ? shared[+raw] : type === 'str' || type === 'e' ? unesc(raw) : +raw;
        }
        rows[+attr(r, 'r') - 1] = row;
      }
      out[attr(tag, 'name')] = rows;
    }
    return out;
  }
  return { write, read };
});
