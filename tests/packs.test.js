const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');
const X = require('../xlsx.js');
const now = new Date(2026, 5, 15, 14).getTime();
// A bag of water costs 10, holds 30 sachets, and each sachet sells for 0.50.
const shop = () => Object.assign(L.emptyState(), { items: [{ id: 'w', name: 'Water', categoryId: '', cost: 10 / 30, price: 0.5, stock: 30, low: 5, pack: 30, createdAt: now }] });

test('selling a whole bag one by one gives the full profit, with nothing lost to rounding', () => {
  const s = shop();
  for (let n = 0; n < 30; n++) L.sell(s, { itemId: 'w', qty: 1, price: 0.5, at: now });
  assert.deepEqual(L.report(s, 7, now).total, { units: 30, revenue: 15, profit: 5 });
  assert.equal(s.items[0].stock, 0);
});

test('the bag price comes back exactly', () => {
  for (const size of [2, 3, 7, 12, 24, 30, 144]) for (const cost of [0.1, 10, 11.99, 250]) assert.equal(L.packCost({ cost: cost / size, pack: size }), cost);
  for (const pack of [undefined, 0, 1, 2.5, '30']) assert.equal(L.packOf({ pack }), 0);
});

test('restocking two bags at a new price', () => {
  const s = shop();
  L.restock(s, { itemId: 'w', qty: 60, cost: 13 / 30 });
  assert.equal(s.items[0].stock, 90);
  assert.equal(L.packCost(s.items[0]), 12); // one bag at 10 and two at 13
});

test('the bag size survives an Excel backup, and older backups still load', async () => {
  const s = shop(); s.items.push({ ...s.items[0], id: 'p', name: 'Pen', pack: undefined });
  const sheets = await X.read(X.write(L.toSheets(s, now)));
  const back = L.fromSheets(sheets);
  assert.deepEqual(back.items.map((i) => [i.name, i.pack, i.cost]), [['Water', 30, 10 / 30], ['Pen', undefined, 10 / 30]]);
  const at = sheets.Items[0].indexOf('In a pack'); sheets.Items.forEach((r) => r.splice(at, 1));
  assert.deepEqual(L.fromSheets(sheets).items.map((i) => i.pack), [undefined, undefined]);
});

test('switching to buying singly clears the bag size online', () => {
  const a = shop(), b = structuredClone(a); delete b.items[0].pack;
  assert.deepEqual(L.changes(a, b).items, [{ id: 'w', set: {}, clear: ['pack'] }]);
});
