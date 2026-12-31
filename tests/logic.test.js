// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');
const examples = require('./examples.js');
const now = new Date(2026, 5, 15, 14).getTime();
const shop = () => Object.assign(L.emptyState(), {
  categories: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
  items: [
    { id: 'x', name: 'X', categoryId: 'a', cost: 2, price: 3, stock: 10, low: 2, createdAt: now - 9 * L.DAY },
    { id: 'y', name: 'Y', categoryId: 'b', cost: 5, price: 9, stock: 4, low: 4, createdAt: now - 9 * L.DAY },
  ],
});

test('price and markup', () => {
  assert.equal(L.priceFromMarkup(10, 50), 15);
  assert.equal(L.priceFromMarkup(1.99, 33), 2.65);
  assert.equal(L.markupFromPrice(10, 15), 50);
  assert.equal(L.markupFromPrice(0, 15), null);
});

test('a sale lowers stock and keeps its own cost and price', () => {
  const s = shop();
  L.sell(s, { itemId: 'x', qty: 4, price: 3, at: now });
  assert.equal(s.items[0].stock, 6);
  s.items[0].cost = 99; s.items[0].price = 1;
  assert.deepEqual(L.report(s, 7, now).total, { units: 4, revenue: 12, profit: 4 });
});

test('cannot sell more than is in stock, or a fraction', () => {
  const s = shop();
  assert.throws(() => L.sell(s, { itemId: 'x', qty: 11, price: 3, at: now }), /only have 10/);
  assert.throws(() => L.sell(s, { itemId: 'x', qty: 1.5, price: 3, at: now }));
  assert.equal(s.items[0].stock, 10);
  assert.equal(s.sales.length, 0);
});

test('undoing a sale puts stock back', () => {
  const s = shop();
  const sale = L.sell(s, { itemId: 'x', qty: 4, price: 3, at: now });
  L.undoSale(s, sale.id);
  assert.equal(s.items[0].stock, 10);
  assert.equal(s.sales.length, 0);
});

test('restocking averages the cost', () => {
  const s = shop();
  L.restock(s, { itemId: 'x', qty: 10, cost: 4 });
  assert.equal(s.items[0].cost, 3);
  assert.equal(s.items[0].stock, 20);
});

test('categories add up and best sellers rank by units', () => {
  const s = shop();
  L.sell(s, { itemId: 'x', qty: 5, price: 3, at: now });
  L.sell(s, { itemId: 'y', qty: 3, price: 9, at: now });
  const r = L.report(s, 0, now);
  assert.deepEqual(r.categories.map((c) => [c.name, c.revenue, c.profit]), [['B', 27, 12], ['A', 15, 5]]);
  assert.deepEqual(r.best.map((b) => b.item.id), ['x', 'y']);
  assert.equal(r.best[0].perDay, 0.5);
  assert.equal(r.best[0].daysLeft, 10);
  assert.deepEqual(r.low.map((i) => i.id), ['y']);
});

test('period counts whole days including today', () => {
  const s = shop();
  L.sell(s, { itemId: 'x', qty: 1, price: 3, at: new Date(2026, 5, 9, 0, 1).getTime() });
  L.sell(s, { itemId: 'x', qty: 2, price: 3, at: new Date(2026, 5, 8, 23, 59).getTime() });
  assert.equal(L.report(s, 7, now).total.units, 1);
  assert.equal(L.report(s, 30, now).total.units, 3);
});

test('deleting an item or category keeps past money', () => {
  const s = shop();
  L.sell(s, { itemId: 'x', qty: 1, price: 3, at: now });
  L.removeItem(s, 'x'); L.removeItem(s, 'y'); L.removeCategory(s, 'a');
  assert.equal(L.liveItems(s).length, 0);
  const r = L.report(s, 0, now);
  assert.equal(r.total.revenue, 3);
  assert.equal(r.categories.find((c) => c.name === 'No category').revenue, 3);
  assert.equal(r.best.length, 0);
});

test('clearing examples keeps what the person added', () => {
  const s = examples(now);
  s.items.push({ id: 'mine', name: 'Mine', categoryId: s.categories[0].id, cost: 1, price: 2, stock: 3, low: 0, createdAt: now });
  L.sell(s, { itemId: 'mine', qty: 1, price: 2, at: now });
  L.removeExamples(s);
  assert.deepEqual(s.items.map((i) => i.id), ['mine']);
  assert.equal(s.sales.length, 1);
  assert.deepEqual(s.categories.map((c) => c.name), ['Drinks']);
});

test('backups round-trip and bad files are refused', () => {
  const s = examples(now);
  assert.deepEqual(L.parseBackup(JSON.stringify(s)), s);
  for (const t of ['', '{}', 'null', '{"version":1,"currency":"USD","categories":[],"items":[{"id":"1"}],"sales":[]}'])
    assert.throws(() => L.parseBackup(t), /not an Inventory Man backup/);
});

test('money is in cedis, and old dollar data moves over once', () => {
  assert.equal(L.emptyState().currency, 'GHS');
  const old = { ...shop(), currency: 'USD' };
  delete old.currencyChosen;
  assert.equal(L.parseBackup(JSON.stringify(old)).currency, 'GHS');
  assert.equal(L.parseBackup(JSON.stringify({ ...old, currencyChosen: true })).currency, 'USD');
  assert.equal(L.parseBackup(JSON.stringify({ ...old, currency: 'EUR' })).currency, 'EUR');
});
