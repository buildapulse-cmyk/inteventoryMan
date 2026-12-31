const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');
const examples = require('./examples.js');
const X = require('../xlsx.js');
const now = new Date(2026, 5, 15, 14, 30).getTime();
const trip = async (s) => L.fromSheets(await X.read(X.write(L.toSheets(s, now))));
const totals = (s) => { const r = L.report(s, 0, now + 1000); return [r.total, r.categories.map((c) => [c.name, c.revenue, c.profit]), r.best.map((b) => [b.item.name, b.units]), r.stockCost]; };

test('an Excel backup restores the same shop', async () => {
  const s = examples(now);
  s.items[0].name = 'Tom & "Jerry" <b> =1+1 é ₵'; s.items[0].cost = 1 / 3;
  L.removeItem(s, s.items[1].id);
  const back = await trip(s);
  assert.deepEqual(totals(back), totals(s));
  const plain = (i) => { const { categoryId, ...rest } = i; return { ...rest, demo: !!i.demo && !i.deleted, deleted: !!i.deleted }; };
  assert.deepEqual(back.items.map(plain), s.items.map(plain));
  assert.deepEqual(back.sales, s.sales);
  assert.equal(back.currency, 'GHS');
});

test('an empty shop round-trips', async () => {
  const back = await trip(L.emptyState());
  assert.deepEqual([back.items, back.sales, back.categories], [[], [], []]);
});

test('rows added or copied in Excel are accepted', async () => {
  const sheets = await X.read(X.write(L.toSheets(examples(now), now)));
  sheets.Items.push(['Rice', 'Food', 10, 15, , 7], [...sheets.Items[1]]);
  sheets.Sales.push([46188, 'rice', , 2, 15, 10]);
  const s = L.fromSheets(sheets), rice = s.items.find((i) => i.name === 'Rice');
  assert.equal(s.categories.find((c) => c.id === rice.categoryId).name, 'Food');
  assert.equal(s.sales.at(-1).itemId, rice.id);
  assert.equal(new Set(s.items.map((i) => i.id)).size, s.items.length);
});

test('mistakes are explained and other workbooks refused', async () => {
  const sheets = await X.read(X.write(L.toSheets(examples(now), now)));
  sheets.Items[2][2] = 'lots';
  assert.throws(() => L.fromSheets(sheets), /Items sheet, row 3: "Costs you" should be a number/);
  assert.throws(() => L.fromSheets({ Sheet1: [['a']] }), /not an Inventory Man backup/);
});
