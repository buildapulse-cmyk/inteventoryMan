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

  /* Price from cost and markup, and the reverse. */
  const priceFromMarkup = (cost, markup) => round2(cost * (1 + markup / 100));
  const markupFromPrice = (cost, price) => (cost > 0 ? round2((price / cost - 1) * 100) : null);

  const liveItems = (s) => s.items.filter((i) => !i.deleted);

  function sell(s, { itemId, qty, price, at }) {
    const item = liveItems(s).find((i) => i.id === itemId);
    if (!item) throw new Error('Choose an item first.');
    if (!Number.isInteger(qty) || qty < 1) throw new Error('Enter how many you sold, 1 or more.');
    if (!(price >= 0) || !Number.isFinite(price)) throw new Error('Enter the price each one sold for.');
    if (qty > item.stock) throw new Error(`You only have ${item.stock} of these in stock.`);
    item.stock -= qty;
    // Price and cost are copied in, so changing an item later never rewrites past profit.
    const sale = { id: uid(), itemId, qty, price, cost: item.cost, at };
    s.sales.push(sale);
    return sale;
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

  /* Removes only the examples; anything the person added stays. */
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
    for (const x of sales) {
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
      const firstSale = Math.min(...sales.filter((x) => x.itemId === r.item.id).map((x) => x.at));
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

  /* Made-up shop so the pages are not empty on the first visit. */
  function examples(now) {
    const s = emptyState();
    const cat = (name) => { const c = { id: uid(), name, demo: true }; s.categories.push(c); return c.id; };
    const drinks = cat('Drinks'), snacks = cat('Snacks'), home = cat('Household');
    const rows = [
      // name, category, cost, price, stock now, low at, units sold and how many days ago
      ['Bottled water', drinks, 0.4, 1, 18, 20, [[0, 9], [1, 12], [2, 8], [4, 11], [6, 10], [9, 14], [13, 9], [20, 12]]],
      ['Orange juice', drinks, 1.6, 2.75, 22, 8, [[1, 4], [3, 3], [8, 5], [15, 4]]],
      ['Potato chips', snacks, 0.9, 1.75, 31, 12, [[0, 6], [2, 7], [5, 5], [10, 8], [18, 6]]],
      ['Chocolate bar', snacks, 0.7, 1.5, 5, 10, [[1, 8], [3, 9], [7, 6], [12, 7]]],
      ['Trail mix', snacks, 2.2, 3.5, 16, 5, [[6, 2], [16, 1]]],
      ['Dish soap', home, 1.8, 3.25, 14, 5, [[2, 2], [11, 3]]],
      ['Paper towels', home, 3.5, 5.5, 9, 4, [[4, 3], [14, 4]]],
      ['Light bulbs', home, 2.5, 4.5, 20, 5, []],
    ];
    for (const [name, categoryId, cost, price, stock, low, sold] of rows) {
      const item = { id: uid(), name, categoryId, cost, price, stock, low, createdAt: now - 25 * DAY, demo: true };
      s.items.push(item);
      for (const [ago, qty] of sold) s.sales.push({ id: uid(), itemId: item.id, qty, price, cost, at: now - ago * DAY });
    }
    return s;
  }

  return { uid, round2, emptyState, priceFromMarkup, markupFromPrice, liveItems, sell, undoSale, restock, removeItem, removeCategory, removeExamples, report, parseBackup, examples, DAY };
});
