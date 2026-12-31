const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');
const now = Date.now();
const shop = () => Object.assign(L.emptyState(), {
  categories: [{ id: 'd', name: 'Drinks' }, { id: 'f', name: 'Food' }],
  items: [['w', 'Bottled water', 'd', 10], ['j', 'Orange juice', 'd', 4], ['r', 'Rice 5kg', 'f', 6], ['b', 'Brown rice', 'f', 0]].map(([id, name, categoryId, stock]) => ({ id, name, categoryId, cost: 1, price: 2, stock, low: 1 })),
});
const names = (list) => list.map((i) => i.name);

test('several items are sold together', () => {
  const s = shop(), made = L.sellMany(s, [{ itemId: 'w', qty: 2, price: 2 }, { itemId: 'r', qty: 1, price: 3 }], now);
  assert.equal(made.length, 2);
  assert.deepEqual(s.items.map((i) => i.stock), [8, 4, 5, 0]);
  assert.equal(L.report(s, 1, now).total.revenue, 7);
});

test('if one item cannot be sold, none are', () => {
  const s = shop(), before = JSON.stringify(s);
  assert.throws(() => L.sellMany(s, [{ itemId: 'w', qty: 2, price: 2 }, { itemId: 'j', qty: 5, price: 2 }], now), /only have 4 of Orange juice/);
  assert.throws(() => L.sellMany(s, [{ itemId: 'j', qty: 3, price: 2 }, { itemId: 'j', qty: 3, price: 2 }], now), /only have 4/);
  assert.throws(() => L.sellMany(s, [{ itemId: 'w', qty: 1, price: NaN }], now), /price/);
  assert.throws(() => L.sellMany(s, [], now));
  assert.equal(JSON.stringify(s), before);
});

test('search matches words in any order, in names and categories', () => {
  const s = shop();
  assert.deepEqual(names(L.find(s, 'rice')), ['Rice 5kg', 'Brown rice']);
  assert.deepEqual(names(L.find(s, 'RICE bro')), ['Brown rice']);
  assert.deepEqual(names(L.find(s, 'drink')), ['Bottled water', 'Orange juice']);
  assert.deepEqual(names(L.find(s, 'drink', new Map([['j', 9]]))), ['Orange juice', 'Bottled water']);
  assert.deepEqual(names(L.find(s, 'zzz')), []);
  assert.equal(L.find(s, ' ').length, 4);
});

test('sw.js carries the version of the files being released', () => {
  const { now: stamped, next } = require('../release.js')();
  assert.equal(stamped, next, 'run: node release.js');
});
