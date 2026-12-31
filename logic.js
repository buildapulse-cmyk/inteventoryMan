/* The sums behind the site: prices, stock, sales and profit. No page code in here. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Logic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DAY = 86400000;
  let counter = 0;
  const uid = () => Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 7);
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  const emptyState = () => ({ version: 1, currency: 'GHS', currencyChosen: true, categories: [], items: [], sales: [] });

  /* Some things are bought by the bag and sold one by one. item.pack is how many are inside, or missing when bought singly.
     Stock, cost and price always count single pieces, and the cost is never rounded: 10 for a bag of 30 must give back 10. */
  const packOf = (i) => (Number.isInteger(i?.pack) && i.pack > 1 ? i.pack : 0);
  const packCost = (i) => round2(i.cost * packOf(i));

  const liveItems = (s) => s.items.filter((i) => !i.deleted);

  /* Finds the item, or explains why this sale cannot be made. */
  function checkSale(s, { itemId, qty, price }) {
    const item = liveItems(s).find((i) => i.id === itemId);
    if (!item) throw new Error('Choose an item first.');
    if (!Number.isInteger(qty) || qty < 1) throw new Error('Enter how many you sold, 1 or more.');
    if (!(price >= 0) || !Number.isFinite(price)) throw new Error('Enter the price each one sold for.');
    if (qty > item.stock) throw new Error(`You only have ${item.stock} of ${item.name} in stock.`);
    return item;
  }
  function sell(s, line) {
    const item = checkSale(s, line), { itemId, qty, price, at } = line;
    item.stock -= qty;
    // Price and cost are copied in, so changing an item later never rewrites past profit.
    const sale = { id: uid(), itemId, qty, price, cost: item.cost, at };
    s.sales.push(sale);
    return sale;
  }

  /* Several items bought together. Either all of them are sold or none. */
  function sellMany(s, lines, at) {
    if (!lines.length) throw new Error('Tap an item to add it to the sale.');
    const wanted = new Map();
    for (const l of lines) {
      wanted.set(l.itemId, (wanted.get(l.itemId) || 0) + l.qty);
      checkSale(s, l); checkSale(s, { ...l, qty: wanted.get(l.itemId) });
    }
    return lines.map((l) => sell(s, { ...l, at }));
  }

  /* Search as people type: every word may be anywhere in the name or category.
     Names that start with the words come first, then the best sellers. */
  function find(s, text, sold = new Map()) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean), names = new Map(s.categories.map((c) => [c.id, c.name.toLowerCase()]));
    const rank = (i) => { const n = i.name.toLowerCase(); return !words.length || n.startsWith(words.join(' ')) ? 0 : n.split(/\s+/).some((w) => w.startsWith(words[0])) ? 1 : 2; };
    return liveItems(s).filter((i) => { const all = i.name.toLowerCase() + ' ' + (names.get(i.categoryId) || ''); return words.every((w) => all.includes(w)); })
      .map((i) => [i, rank(i)]).sort(([a, x], [b, y]) => x - y || (sold.get(b.id) || 0) - (sold.get(a.id) || 0) || a.name.localeCompare(b.name)).map(([i]) => i);
  }

  function undoSale(s, saleId) {
    const n = s.sales.findIndex((x) => x.id === saleId);
    if (n < 0) return;
    const [sale] = s.sales.splice(n, 1);
    const item = s.items.find((i) => i.id === sale.itemId);
    if (item) item.stock += sale.qty;
  }

  /* New stock at a different cost: the item's cost becomes the average of old and new. */
  function restock(s, { itemId, qty, cost }) {
    const item = liveItems(s).find((i) => i.id === itemId);
    if (!item) throw new Error('That item no longer exists.');
    if (!Number.isInteger(qty) || qty < 1) throw new Error('Enter how many arrived, 1 or more.');
    if (!(cost >= 0) || !Number.isFinite(cost)) throw new Error('Enter what each one cost you.');
    item.cost = (item.stock * item.cost + qty * cost) / (item.stock + qty);
    item.stock += qty;
    return item;
  }

  /* Items that have sales are hidden rather than erased, so past totals stay right. */
  function removeItem(s, itemId) {
    const item = s.items.find((i) => i.id === itemId);
    if (!item) return;
    if (s.sales.some((x) => x.itemId === itemId)) item.deleted = true;
    else s.items = s.items.filter((i) => i.id !== itemId);
  }

  function removeCategory(s, categoryId) {
    s.categories = s.categories.filter((c) => c.id !== categoryId);
    s.items.forEach((i) => { if (i.categoryId === categoryId) i.categoryId = ''; });
  }

  /* The first versions started with made-up items, marked demo. This removes them; anything the person added stays. */
  function removeExamples(s) {
    const gone = new Set(s.items.filter((i) => i.demo).map((i) => i.id));
    s.items = s.items.filter((i) => !gone.has(i.id));
    s.sales = s.sales.filter((x) => !gone.has(x.itemId));
    s.categories = s.categories.filter((c) => !c.demo || s.items.some((i) => i.categoryId === c.id));
    s.categories.forEach((c) => { delete c.demo; });
  }

  const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  function periodStart(days, now) {
    if (!days) return -Infinity;
    const d = new Date(startOfDay(now));
    d.setDate(d.getDate() - (days - 1));
    return d.getTime();
  }

  function report(s, days, now) {
    const from = periodStart(days, now);
    const sales = s.sales.filter((x) => x.at >= from && x.at <= now);
    const add = (t, x) => { t.units += x.qty; t.revenue += x.qty * x.price; t.profit += x.qty * (x.price - x.cost); return t; };
    const zero = () => ({ units: 0, revenue: 0, profit: 0 });
    const tidy = (t) => { t.revenue = round2(t.revenue); t.profit = round2(t.profit); return t; };
    const byItem = new Map(), byCat = new Map(), total = zero();
    const itemOf = new Map(s.items.map((i) => [i.id, i]));
    s.categories.forEach((c) => byCat.set(c.id, { id: c.id, name: c.name, ...zero() }));
    const firstSold = new Map();
    for (const x of sales) {
      firstSold.set(x.itemId, Math.min(x.at, firstSold.get(x.itemId) ?? Infinity));
      add(total, x);
      const item = itemOf.get(x.itemId);
      if (!byItem.has(x.itemId)) byItem.set(x.itemId, { item, ...zero() });
      add(byItem.get(x.itemId), x);
      const key = item && byCat.has(item.categoryId) ? item.categoryId : '';
      if (!byCat.has(key)) byCat.set(key, { id: '', name: 'No category', ...zero() });
      add(byCat.get(key), x);
    }
    const best = [...byItem.values()].filter((r) => r.item && !r.item.deleted).map((r) => {
      tidy(r);
      // Speed counts from the later of the period's start and the item's first day.
      const firstSale = firstSold.get(r.item.id);
      const begin = Math.max(from, Math.min(r.item.createdAt ?? firstSale, firstSale));
      const span = Math.max(1, Math.round((startOfDay(now) - startOfDay(begin)) / DAY) + 1);
      r.perDay = r.units / span;
      r.daysLeft = r.item.stock / r.perDay;
      return r;
    }).sort((a, b) => b.units - a.units || b.revenue - a.revenue);
    const live = liveItems(s);
    return {
      total: tidy(total), best,
      categories: [...byCat.values()].map(tidy).sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name)),
      stockUnits: live.reduce((n, i) => n + i.stock, 0),
      stockCost: round2(live.reduce((n, i) => n + i.stock * i.cost, 0)),
      low: live.filter((i) => i.stock <= i.low).sort((a, b) => a.stock - b.stock),
    };
  }

  /* Checks a backup file before it replaces anything. */
  function parseBackup(text) {
    const bad = () => new Error('That file is not an Inventory Man backup.');
    let d;
    try { d = JSON.parse(text); } catch { throw bad(); }
    return check(d);
  }
  function check(d) {
    const bad = () => new Error('That file is not an Inventory Man backup.');
    const num = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
    const str = (v) => typeof v === 'string';
    const ok = d && d.version === 1 && /^[A-Z]{3}$/.test(d.currency) &&
      [d.categories, d.items, d.sales].every(Array.isArray) &&
      d.categories.every((c) => c && str(c.id) && str(c.name)) &&
      d.items.every((i) => i && str(i.id) && str(i.name) && str(i.categoryId) && [i.cost, i.price, i.stock, i.low].every(num)) &&
      d.sales.every((x) => x && str(x.id) && str(x.itemId) && [x.qty, x.price, x.cost, x.at].every(num));
    if (!ok) throw bad();
    // The first version started in dollars without asking, so data from it moves to cedis once.
    if (!d.currencyChosen) { if (d.currency === 'USD') d.currency = 'GHS'; d.currencyChosen = true; }
    return d;
  }

  /* ---- The Excel backup: one sheet each for items, sales and categories ---- */
  // Excel counts days since 1900 in local time.
  const toExcelDate = (t) => (t - new Date(t).getTimezoneOffset() * 60000) / DAY + 25569;
  const fromExcelDate = (n) => { const u = new Date(Math.round((n - 25569) * DAY)); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds(), u.getUTCMilliseconds()).getTime(); };
  const col = (title, type, width, hidden) => ({ title, type, width, hidden });

  function toSheets(s, now) {
    const catName = new Map(s.categories.map((c) => [c.id, c.name])), itemOf = new Map(s.items.map((i) => [i.id, i]));
    const totals = report(s, 0, now).categories;
    return [
      { name: 'Items', cols: [col('Item', 'text', 28), col('Category', 'text', 18), col('Costs you', 'money'), col('You sell at', 'money'), col('Profit each', 'money'), col('In stock', 'int', 10), col('Warn at', 'int', 10), col('In a pack', 'int', 10), col('Added', 'date'), col('Note', 'text', 12), col('Item ID', 'text', 20, true)],
        rows: s.items.map((i) => [i.name, catName.get(i.categoryId) || '', i.cost, i.price, round2(i.price - i.cost), i.stock, i.low, packOf(i) || '', i.createdAt ? toExcelDate(i.createdAt) : '', i.deleted ? 'Deleted' : i.demo ? 'Example' : '', i.id]) },
      { name: 'Sales', cols: [col('Date', 'date'), col('Item', 'text', 28), col('Category', 'text', 18), col('Sold', 'int', 10), col('Price each', 'money'), col('Cost each', 'money'), col('Total', 'money'), col('Profit', 'money'), col('Sale ID', 'text', 20, true), col('Item ID', 'text', 20, true)],
        rows: s.sales.map((x) => { const i = itemOf.get(x.itemId); return [toExcelDate(x.at), i ? i.name : 'Deleted item', (i && catName.get(i.categoryId)) || '', x.qty, x.price, x.cost, round2(x.qty * x.price), round2(x.qty * (x.price - x.cost)), x.id, x.itemId]; }) },
      { name: 'Categories', cols: [col('Category', 'text', 24), col('Sold', 'int', 10), col('Sales', 'money'), col('Profit', 'money'), col('Note', 'text', 12)],
        rows: s.categories.map((c) => { const t = totals.find((r) => r.id === c.id); return [c.name, t.units, t.revenue, t.profit, c.demo ? 'Example' : '']; }) },
      { name: 'About', cols: [col('Inventory Man backup', 'text', 24), col('Value', 'text', 40)],
        rows: [['Currency', s.currency], ['Backup version', 1], ['To load this back in', 'Backup and settings, then Restore a backup']] },
    ];
  }

  /* Rebuilds the shop from the sheets, including rows the person added or changed in Excel. */
  function fromSheets(sheets) {
    const text = (v) => (v === undefined || v === null ? '' : String(v).trim());
    const table = (name, needs) => {
      const [head, ...rows] = sheets[name] || [], titles = Array.from(head || [], text);
      if (!needs.every((n) => titles.includes(n))) throw new Error('That file is not an Inventory Man backup.');
      return Array.from(rows, (r, n) => ({ line: n + 2, get: (t) => (titles.includes(t) ? (r || [])[titles.indexOf(t)] : undefined), empty: !(r || []).some((v) => text(v) !== '') })).filter((r) => !r.empty);
    };
    const number = (sheet, row, title, whole, blank) => {
      const v = row.get(title), n = text(v) === '' ? blank : Number(v);
      if (n === undefined || !Number.isFinite(n) || n < 0 || (whole && !Number.isInteger(n))) throw new Error(`In the ${sheet} sheet, row ${row.line}: "${title}" should be a ${whole ? 'whole ' : ''}number.`);
      return n;
    };
    const items = table('Items', ['Item', 'Category', 'Costs you', 'You sell at', 'In stock']), sales = table('Sales', ['Date', 'Item', 'Sold', 'Price each', 'Cost each']), cats = table('Categories', ['Category']);
    const s = emptyState(), used = new Set();
    // Copied rows in Excel carry the same hidden ID, so a repeat gets a new one.
    const freshId = (v) => { let id = text(v); if (!/^[\w-]{1,64}$/.test(id) || used.has(id)) id = uid(); used.add(id); return id; };
    const category = (v) => {
      const name = text(v); if (!name) return { id: '' };
      let c = s.categories.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!c) s.categories.push(c = { id: uid(), name });
      return c;
    };
    cats.forEach((r) => { const c = category(r.get('Category')); if (c.id && text(r.get('Note')) === 'Example') c.demo = true; });
    items.forEach((r) => {
      const name = text(r.get('Item')); if (!name) throw new Error(`In the Items sheet, row ${r.line}: the item needs a name.`);
      const i = { id: freshId(r.get('Item ID')), name, categoryId: category(r.get('Category')).id, cost: number('Items', r, 'Costs you'), price: number('Items', r, 'You sell at'), stock: number('Items', r, 'In stock', true), low: number('Items', r, 'Warn at', true, 0) };
      const pack = number('Items', r, 'In a pack', true, 0); if (pack > 1) i.pack = pack;
      const added = r.get('Added'), note = text(r.get('Note'));
      if (typeof added === 'number') i.createdAt = fromExcelDate(added);
      if (note === 'Deleted') i.deleted = true;
      if (note === 'Example') i.demo = true;
      s.items.push(i);
    });
    sales.forEach((r) => {
      const at = r.get('Date'), name = text(r.get('Item')), itemId = text(r.get('Item ID'));
      if (typeof at !== 'number' || at < 25569) throw new Error(`In the Sales sheet, row ${r.line}: "Date" is not a date.`);
      const qty = number('Sales', r, 'Sold', true); if (!qty) throw new Error(`In the Sales sheet, row ${r.line}: "Sold" should be 1 or more.`);
      let item = s.items.find((i) => i.id === itemId) || s.items.find((i) => i.name.toLowerCase() === name.toLowerCase());
      if (!item) s.items.push(item = { id: freshId(itemId), name: name || 'Deleted item', categoryId: category(r.get('Category')).id, cost: 0, price: 0, stock: 0, low: 0, deleted: true });
      s.sales.push({ id: freshId(r.get('Sale ID')), itemId: item.id, qty, price: number('Sales', r, 'Price each'), cost: number('Sales', r, 'Cost each'), at: fromExcelDate(at) });
    });
    const about = (sheets.About || []).find((r) => r && text(r[0]) === 'Currency');
    if (about && /^[A-Z]{3}$/.test(text(about[1]))) s.currency = text(about[1]);
    return check(s);
  }

  /* ---- Keeping an online copy in step ---- */
  const dayKey = (at) => new Date(at).toISOString().slice(0, 10); // world time, so every device files a sale the same way

  /* What changed between two versions of the shop, as small writes.
     Stock is sent as "3 fewer" and not "now 7", so two devices selling at once both count.
     exact: item ids (or true for all) whose stock the person set to a counted number. */
  function changes(base, next, exact) {
    const before = (list) => new Map(list.map((x) => [x.id, x]));
    const out = { settings: null, categories: [], items: [], sales: [] };
    if (base.currency !== next.currency || base.currencyChosen !== next.currencyChosen) out.settings = { currency: next.currency, currencyChosen: !!next.currencyChosen };
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    for (const kind of ['categories', 'sales']) {
      const old = before(base[kind]);
      for (const x of next[kind]) { const was = old.get(x.id); old.delete(x.id); if (!was || !same(was, x)) out[kind].push({ id: x.id, set: x }); }
      for (const x of old.values()) out[kind].push({ id: x.id, remove: true, ...(kind === 'sales' && { at: x.at }) });
      // A sale that moved to another day has to leave its old day.
      if (kind === 'sales') { const was = before(base.sales); for (const x of next.sales) { const w = was.get(x.id); if (w && dayKey(w.at) !== dayKey(x.at)) out.sales.push({ id: x.id, remove: true, at: w.at }); } }
    }
    const old = before(base.items);
    for (const x of next.items) {
      const was = old.get(x.id); old.delete(x.id);
      if (!was) { out.items.push({ id: x.id, set: { ...x }, clear: [] }); continue; }
      const op = { id: x.id, set: {}, clear: Object.keys(was).filter((k) => x[k] === undefined && was[k] !== undefined) };
      for (const k of Object.keys(x)) if (k !== 'stock' && x[k] !== undefined && x[k] !== was[k]) op.set[k] = x[k];
      if (exact === true || exact?.includes(x.id)) { if (exact === true || x.stock !== was.stock) op.set.stock = x.stock; } else if (x.stock !== was.stock) op.addStock = x.stock - was.stock;
      if (Object.keys(op.set).length || op.clear.length || op.addStock) out.items.push(op);
    }
    for (const id of old.keys()) out.items.push({ id, remove: true });
    return out;
  }

  /* Turns the online records back into a shop. Half-written records are left out, not guessed at. */
  function assemble(root, items, days) {
    const s = emptyState(), num = (n) => typeof n === 'number' && Number.isFinite(n);
    if (/^[A-Z]{3}$/.test(root?.currency)) s.currency = root.currency;
    s.categories = Object.entries(root?.categories || {}).filter(([, c]) => typeof c?.name === 'string').map(([id, c]) => ({ ...c, id })).sort((a, b) => (a.id < b.id ? -1 : 1));
    s.items = items.filter((i) => typeof i.name === 'string' && [i.cost, i.price, i.stock, i.low].every(num)).map((i) => ({ ...i, categoryId: i.categoryId || '', stock: Math.max(0, i.stock) }));
    for (const d of days) for (const [id, x] of Object.entries(d.sales || {})) if (x && [x.qty, x.price, x.cost, x.at].every(num)) s.sales.push({ ...x, id });
    s.sales.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    return s;
  }

  /* Adds one shop's records to another. Anything in both keeps the first shop's version, stock included. */
  function combine(main, extra) {
    const s = structuredClone(main), add = structuredClone(extra), moved = new Map();
    removeExamples(add);
    for (const c of add.categories) {
      const twin = s.categories.find((x) => x.id === c.id) || s.categories.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
      if (twin) moved.set(c.id, twin.id); else s.categories.push(c);
    }
    const items = new Set(s.items.map((i) => i.id)), sales = new Set(s.sales.map((x) => x.id));
    for (const i of add.items) if (!items.has(i.id)) s.items.push({ ...i, categoryId: moved.get(i.categoryId) ?? i.categoryId });
    for (const x of add.sales) if (!sales.has(x.id)) s.sales.push(x);
    return s;
  }

  return { uid, round2, emptyState, packOf, packCost, liveItems, sell, sellMany, find, undoSale, restock, removeItem, removeCategory, removeExamples, report, parseBackup, toSheets, fromSheets, dayKey, changes, assemble, combine, DAY };
});
