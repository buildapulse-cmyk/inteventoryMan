const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');
const examples = require('./examples.js');
const now = new Date(2026, 5, 15, 14).getTime();
const shop = () => Object.assign(L.emptyState(), {
  categories: [{ id: 'a', name: 'Drinks' }],
  items: [{ id: 'x', name: 'Water', categoryId: 'a', cost: 2, price: 3, stock: 10, low: 2 }, { id: 'y', name: 'Juice', categoryId: 'a', cost: 5, price: 9, stock: 4, low: 4, demo: true }],
});

test('a sale is sent as one sale and a drop in stock', () => {
  const a = shop(), b = structuredClone(a);
  const sale = L.sell(b, { itemId: 'x', qty: 3, price: 3, at: now });
  assert.deepEqual(L.changes(a, b), { settings: null, categories: [], items: [{ id: 'x', set: {}, clear: [], addStock: -3 }], sales: [{ id: sale.id, set: sale }] });
  L.undoSale(b, sale.id);
  assert.deepEqual(L.changes(a, b), { settings: null, categories: [], items: [], sales: [] });
});

test('edits send only what changed, and a counted stock number is exact', () => {
  const a = shop(), b = structuredClone(a);
  b.items[0].price = 4; b.items[0].stock = 7; delete b.items[1].demo; b.currency = 'USD';
  const c = L.changes(a, b, ['x']);
  assert.deepEqual(c.items, [{ id: 'x', set: { price: 4, stock: 7 }, clear: [] }, { id: 'y', set: {}, clear: ['demo'] }]);
  assert.deepEqual(c.settings, { currency: 'USD', currencyChosen: true });
});

test('removals are sent, with the day a sale belongs to', () => {
  const a = shop(); const sale = L.sell(a, { itemId: 'x', qty: 1, price: 3, at: now });
  const c = L.changes(a, L.emptyState());
  assert.deepEqual(c.sales, [{ id: sale.id, remove: true, at: now }]);
  assert.deepEqual(c.items.map((i) => [i.id, i.remove]), [['x', true], ['y', true]]);
  assert.deepEqual(c.categories, [{ id: 'a', remove: true }]);
});

test('a sale restored on another day leaves its old day', () => {
  const a = shop(); const sale = L.sell(a, { itemId: 'x', qty: 1, price: 3, at: now });
  const b = structuredClone(a); b.sales[0].at = now - 3 * L.DAY;
  assert.deepEqual(L.changes(a, b).sales, [{ id: sale.id, set: b.sales[0] }, { id: sale.id, remove: true, at: now }]);
});

test('online records become a shop again; broken ones are skipped', () => {
  const s = shop(); const sale = L.sell(s, { itemId: 'x', qty: 1, price: 3, at: now });
  const { id, ...body } = sale;
  assert.deepEqual(L.assemble({ currency: 'GHS', categories: { a: { name: 'Drinks' } } }, [...s.items, { id: 'z', stock: -2 }], [{ id: L.dayKey(now), sales: { [id]: body, bad: { qty: 1 } } }]), s);
  assert.equal(L.assemble(undefined, [{ ...s.items[0], stock: -2 }], []).items[0].stock, 0);
});

test('combining keeps both shops, joins same-named categories, drops examples', () => {
  const main = shop(), extra = examples(now);
  const drinks = extra.categories.find((c) => c.name === 'Drinks').id;
  extra.items.push({ id: 'mine', name: 'Tea', categoryId: drinks, cost: 1, price: 2, stock: 3, low: 0 }, { ...main.items[0], stock: 1 });
  L.sell(extra, { itemId: 'mine', qty: 1, price: 2, at: now });
  const s = L.combine(main, extra);
  assert.deepEqual(s.items.map((i) => [i.id, i.stock, i.categoryId]), [['x', 10, 'a'], ['y', 4, 'a'], ['mine', 2, 'a']]);
  assert.equal(s.sales.length, 1);
  assert.equal(s.categories.length, 1);
  assert.deepEqual(L.combine(s, extra), s);
});
