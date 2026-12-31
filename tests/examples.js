const { uid, emptyState, DAY } = require('../logic.js');
  /* Made-up shop for the tests. */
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
module.exports = examples;
