'use strict'; // also keeps the functions below from replacing the browser's own, such as window.open
/* The pages: reads and saves the data, draws the screens, handles the buttons. */
{
const L = window.Logic, KEY = 'inventory-man';
const $ = (q) => document.querySelector(q);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const CURRENCIES = ['GHS', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'NGN', 'KES', 'ZAR', 'INR', 'PHP', 'JMD', 'TTD', 'MXN', 'BRL', 'AED'];
const PERIODS = [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days'], [0, 'All time']];

// Where the data is: 'guest' = this browser, 'account' = online, 'loading' = finding out.
const SIGNED_IN = KEY + '-signed-in', NO_ACCOUNT = KEY + '-no-account', SITE = 'https://buildapulse-cmyk.github.io/inteventoryMan/';
let mode = 'guest', cloud = null, user = null, shop = null, base = null, status = {}, slow = false, offered = false, googleFailed = false;
let state, blocked = '', days = 30, filter = 'all', search = '', allItems = false, undo = null, toastTimer, newVersion = false;

function load() {
  let text = null;
  try { text = localStorage.getItem(KEY); } catch { blocked = 'This browser is not letting the site save anything. Changes will be lost when you close the page.'; }
  if (text === null) return L.emptyState();
  try { const s = L.parseBackup(text); L.removeExamples(s); return s; } catch {
    // Never overwrite data we could not read: keep a copy aside first.
    try { localStorage.setItem(KEY + '-unreadable-' + Date.now(), text); } catch {}
    blocked = 'Your saved data could not be read, so a copy was set aside. If you have a backup file, restore it from "Backup and settings".';
    return L.emptyState();
  }
}
const copy = (s) => structuredClone(s);
/* exact: items whose stock was typed in as a count, or true for all. See Logic.changes. */
function save(exact) {
  if (mode === 'account') {
    const from = base; base = copy(state);
    shop.push(from, base, exact).catch(notSaved);
    return render();
  }
  navigator.storage?.persist?.().catch(() => {}); // asks the browser not to tidy this data away
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { blocked = 'The last change could not be saved in this browser. Download a backup now so you don\'t lose it.'; }
  render();
}

let moneyFormat = null; // slow to make, so it is kept until the currency changes
const money = (n) => {
  if (moneyFormat?.of !== state.currency) moneyFormat = { of: state.currency, as: new Intl.NumberFormat(undefined, { style: 'currency', currency: state.currency, currencyDisplay: 'narrowSymbol' }) };
  return moneyFormat.as.format(n === 0 ? 0 : n);
};
const dayFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const count = (n) => n.toLocaleString();
const catName = (id) => state.categories.find((c) => c.id === id)?.name || 'No category';
const itemById = (id) => state.items.find((i) => i.id === id);
const sortedItems = () => L.liveItems(state).sort((a, b) => a.name.localeCompare(b.name));
const isoDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const page = () => (['overview', 'items', 'sales', 'sell'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview');
const periodPicker = () => `<label class="period"><span class="small dim">Showing </span><select id="period">${PERIODS.map(([d, t]) => `<option value="${d}"${d === days ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
const width = (v, max) => (max > 0 && v > 0 ? Math.max(1, (v / max) * 100) : 0);

function lasts(r) {
  if (r.item.stock === 0) return '<span class="bad">Sold out</span>';
  const d = Math.floor(r.daysLeft);
  if (d > 365) return `${count(r.item.stock)} left`;
  if (d < 1) return '<span class="bad">Could sell out today</span>';
  return `<span class="${d <= 7 ? 'bad' : 'dim'}">About ${d} ${d === 1 ? 'day' : 'days'} of stock left</span>`;
}

function overview() {
  const r = L.report(state, days, Date.now());
  const top = r.best.slice(0, 8), maxUnits = top[0]?.units || 0;
  const maxCat = Math.max(0, ...r.categories.map((c) => Math.max(c.revenue, c.profit)));
  const none = '<p class="dim">No sales in this period yet. Record a sale and it will show up here.</p>';
  return `<div class="head"><h1>Overview</h1>${periodPicker()}</div>
  <div class="figures">
    <div>Sales<b>${money(r.total.revenue)}</b><span class="small dim">${count(r.total.units)} sold</span></div>
    <div>Profit<b class="${r.total.profit < 0 ? 'bad' : ''}">${money(r.total.profit)}</b><span class="small dim">Sales minus what items cost you</span></div>
    <div>In stock now<b>${count(r.stockUnits)}</b><span class="small dim">Cost you ${money(r.stockCost)}</span></div>
    <div>Running low<b class="${r.low.length ? 'bad' : ''}">${r.low.length}</b><span class="small dim">${r.low.length === 1 ? 'item to restock' : 'items to restock'}</span></div>
  </div>
  <div class="cols">
    <section><h2>Flying off the shelf</h2><p class="dim">Your best sellers, by number sold</p>
      ${top.length ? `<ol class="bars">${top.map((x) => `<li><div class="name"><span>${esc(x.item.name)}</span><span class="small">${lasts(x)}</span></div>
        <div class="track"><div class="bar" style="width:${width(x.units, maxUnits)}%"></div><span>${count(x.units)} sold</span></div></li>`).join('')}</ol>` : none}
    </section>
    <section><h2>Money by category</h2><p class="dim">What each category is bringing in</p>
      ${r.categories.length ? `<div class="key"><span><i></i>Sales</span><span><i class="p"></i>Profit</span></div>
      <ul class="bars">${r.categories.map((c) => `<li><div class="name"><span>${esc(c.name)}</span><span class="small dim">${count(c.units)} sold</span></div>
        <div class="track"><div class="bar" style="width:${width(c.revenue, maxCat)}%"></div><span>${money(c.revenue)}</span></div>
        <div class="track" style="margin-top:2px"><div class="bar p" style="width:${width(c.profit, maxCat)}%"></div><span class="${c.profit < 0 ? 'bad' : ''}">${money(c.profit)}</span></div></li>`).join('')}</ul>`
      : '<p class="dim">You have no categories yet.</p><p><button data-act="categories">Create a category</button></p>'}
    </section>
  </div>
  ${r.low.length ? `<section class="low"><h2>Time to restock</h2><p class="dim">These are at or below the low-stock number you set</p><ul>${r.low.map((i) => `<li><span>${esc(i.name)}</span><span class="bad">${i.stock ? count(i.stock) + ' left' : 'Sold out'}</span><button data-act="restock" data-id="${esc(i.id)}">Add stock</button></li>`).join('')}</ul></section>` : ''}`;
}

function itemRows() {
  const typed = search.trim(), list = (typed ? L.find(state, typed) : sortedItems()).filter((i) => typed || filter === 'all' || i.categoryId === filter);
  if (!list.length) return '<p class="dim">No items match.</p>';
  return `<table><thead><tr><th>Item</th><th>Category</th><th class="n">Costs you</th><th class="n">You sell at</th><th class="n">Profit each</th><th class="n">In stock</th><th></th></tr></thead><tbody>${list.slice(0, allItems ? Infinity : 60).map((i) => `<tr>
    <td class="wide"><b>${esc(i.name)}</b></td><td data-l="Category">${esc(catName(i.categoryId))}</td>
    <td class="n" data-l="Costs you">${money(i.cost)}${L.packOf(i) ? `<span class="each">${money(L.packCost(i))} for ${count(i.pack)}</span>` : ''}</td><td class="n" data-l="You sell at">${money(i.price)}</td>
    <td class="n ${i.price < i.cost ? 'bad' : ''}" data-l="Profit each">${money(i.price - i.cost)}${L.packOf(i) ? `<span class="each">${money((i.price - i.cost) * i.pack)} a pack</span>` : ''}</td>
    <td class="n" data-l="In stock">${count(i.stock)}${i.stock <= i.low ? `<span class="tag">${i.stock ? 'Low' : 'Sold out'}</span>` : ''}</td>
    <td class="wide"><div class="row"><button data-act="sell" data-id="${esc(i.id)}" aria-label="Sell ${esc(i.name)}"${i.stock ? '' : ' disabled'}>Sell</button><button data-act="restock" data-id="${esc(i.id)}" aria-label="Add stock of ${esc(i.name)}">Add stock</button><button data-act="edit" data-id="${esc(i.id)}" aria-label="Edit ${esc(i.name)}">Edit</button></div></td></tr>`).join('')}</tbody></table>${!allItems && list.length > 60 ? `<p class="dim">${count(list.length - 60)} more. Type a name above to find one, or <button class="link" data-act="allitems">show them all</button></p>` : ''}`;
}
function items() {
  if (filter !== 'all' && filter !== '' && !state.categories.some((c) => c.id === filter)) filter = 'all';
  const live = L.liveItems(state);
  const month = L.report(state, 30, Date.now()), earned = new Map([['all', month.total.revenue], ...month.categories.map((c) => [c.id, c.revenue])]);
  return `<div class="head"><h1>Items</h1><div class="row"><button data-act="categories">Edit categories</button><button class="main" data-act="edit">Add an item</button></div></div>
  ${live.length ? `${categoryCards('filter', filter, (id) => `${itemsIn(id)}<br>${money(earned.get(id) || 0)} in 30 days`)}
    <input class="search" id="search" type="search" placeholder="Find an item" aria-label="Find an item" value="${esc(search)}"><div id="rows">${itemRows()}</div>`
  : `<div class="empty"><h2>${state.categories.length ? 'Add your first item' : 'Start with a category'}</h2><p class="dim">${state.categories.length ? 'Enter what it costs you and what you sell it for, and the site works out your profit.' : 'For example Shoes, Drinks or Phone cases. Then put your items in it.'}</p>
    <button class="main" data-act="${state.categories.length ? 'edit' : 'categories'}">${state.categories.length ? 'Add an item' : 'Create a category'}</button></div>`}`;
}

function sales() {
  const list = [...state.sales].sort((a, b) => b.at - a.at), shown = list.slice(0, 100);
  return `<div class="head"><h1>Sales</h1><button class="main" data-act="sell">Record a sale</button></div>
  ${list.length ? `<table><thead><tr><th>Date</th><th>Item</th><th class="n">Sold</th><th class="n">Price each</th><th class="n">Total</th><th class="n">Profit</th><th></th></tr></thead><tbody>${shown.map((x) => {
    const p = x.qty * (x.price - x.cost), name = itemById(x.itemId)?.name || 'Deleted item';
    return `<tr><td data-l="Date">${dayFormat.format(x.at)}</td><td><b>${esc(name)}</b></td><td class="n" data-l="Sold">${count(x.qty)}</td><td class="n" data-l="Price each">${money(x.price)}</td><td class="n" data-l="Total">${money(x.qty * x.price)}</td><td class="n ${p < 0 ? 'bad' : ''}" data-l="Profit">${money(p)}</td><td class="wide"><div class="row"><button data-act="unsell" data-id="${esc(x.id)}" aria-label="Remove sale of ${esc(name)}">Remove</button></div></td></tr>`;
  }).join('')}</tbody></table>${list.length > shown.length ? `<p class="dim">Showing the latest 100 of ${count(list.length)} sales. All of them count in your totals.</p>` : ''}`
  : '<div class="empty"><h2>No sales yet</h2><p class="dim">When you sell something, record it here. Stock and profit update by themselves.</p></div>'}`;
}

function showStatus() {
  $('#where').textContent = mode === 'account' ? (navigator.onLine === false ? 'Offline. Changes will upload when the internet is back.' : status.waiting ? 'Saving to your account…' : 'Saved to your account.')
    : mode === 'guest' ? 'Your data is saved in this browser, on this device.' : '';
}
function render() {
  showStatus();
  $('#signout').hidden = mode !== 'account';
  // On the web, the inventory opens after signing in. The one exception is a browser that already holds the person's own items.
  const mine = mode === 'guest' ? L.liveItems(state).length : 0;
  const welcome = mode === 'guest' && onWeb && !user && !(mine && flag(NO_ACCOUNT));
  document.body.classList.toggle('welcome', welcome);
  if (welcome) {
    $('#notice').innerHTML = blocked ? `<div role="alert"><span>${esc(blocked)}</span></div>` : '';
    $('#main').innerHTML = window.welcomePage({ ready: !!cloud, failed: googleFailed, saved: mine ? `You have ${count(mine)} ${mine === 1 ? 'item' : 'items'} saved in this browser. Sign in and you can bring ${mine === 1 ? 'it' : 'them'} with you.` : '' });
    return;
  }
  if (mode === 'loading') {
    $('#notice').innerHTML = '';
    $('#main').innerHTML = `<div class="empty"><h2>Opening your inventory…</h2>${slow ? '<p class="dim">This is taking longer than usual. Check your internet connection.</p><button data-act="reload">Try again</button>' : ''}</div>`;
    return;
  }
  const p = page();
  document.querySelectorAll('nav a').forEach((a) => (a.hash === '#' + p ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $('#notice').innerHTML = blocked ? `<div role="alert"><span>${esc(blocked)}</span></div>` : '';
  document.body.classList.toggle('selling', p === 'sell');
  keepFocus(() => { $('#main').innerHTML = { overview, items, sales, sell: sellPage }[p](); });
  freshStart();
}

function toast(text, undoFn) {
  clearTimeout(toastTimer); undo = undoFn || null;
  $('#toast').innerHTML = `<span>${esc(text)}</span>${undo ? '<button data-act="undo">Undo</button>' : ''}`;
  toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; undo = null; freshStart(); }, 7000);
}

/* ---- Pop-up forms ---- */
const dlg = $('#dialog');
function openDialog(title, body, onSubmit) {
  dlg.innerHTML = `<h2 id="dialog-title">${esc(title)}</h2>${body}`;
  const form = dlg.querySelector('form');
  if (form) form.onsubmit = (e) => {
    e.preventDefault();
    try { onSubmit(form.elements, e.submitter); } catch (err) { dlg.querySelector('.error').textContent = err.message; }
  };
  if (!dlg.open) dlg.showModal();
}
const close = () => dlg.close();
const actions = (ok, left = '') => `<p class="error" role="alert"></p><div class="actions">${left}<button type="button" data-act="close">Cancel</button><button class="main">${ok}</button></div>`;
const cents = 'type="number" min="0" step="any" inputmode="decimal" required';
const whole = 'type="number" step="1" inputmode="numeric" required';
function ask(title, text, ok, fn) {
  openDialog(title, `<form><p>${esc(text)}</p>${actions(ok)}</form>`, () => { close(); fn(); });
}

/* Bought singly or by the bag: shows the boxes that go with the choice. Hidden boxes are switched off so they are not required. */
const buyChoice = (pack) => `<div class="buy" role="radiogroup" aria-labelledby="buy-title"><span id="buy-title">How do you buy it?</span>
    <label><input type="radio" name="buy" value="one"${pack ? '' : ' checked'}>One by one</label><label><input type="radio" name="buy" value="pack"${pack ? ' checked' : ''}>By the bag, box or pack</label></div>`;
function onBuyChoice(f, changed) {
  const show = () => dlg.querySelectorAll('[data-buy]').forEach((el) => {
    el.hidden = el.dataset.buy !== f.buy.value;
    el.querySelectorAll('input').forEach((x) => { x.disabled = el.hidden; });
  });
  f.buy.forEach((r) => { r.onchange = () => { show(); changed(); }; });
  show();
}
const piecesIn = (f) => (f.buy.value === 'pack' ? +f.packs.value * +f.size.value + +(f.loose?.value || 0) : +f.stock.value);
/* What one piece cost. The exact average cost is left alone unless the person typed a new one. */
function typedCost(f, i) {
  if (f.buy.value === 'pack') {
    const size = +f.size.value, paid = +f.packcost.value;
    return i && size === L.packOf(i) && paid === L.packCost(i) ? i.cost : paid / size;
  }
  return i && +f.cost.value === L.round2(i.cost) ? i.cost : +f.cost.value;
}

function editItem(id, sameCategory, buyPack) {
  const i = id ? itemById(id) : null;
  const preset = i ? i.categoryId : sameCategory !== undefined ? sameCategory : state.categories.some((c) => c.id === filter) ? filter : state.categories[0]?.id || '';
  const pack = L.packOf(i), had = i ? i.stock : null;
  openDialog(i ? 'Edit item' : 'Add an item', `<form autocomplete="off">
    <label>Item name<input id="f-name" name="name" required maxlength="100" value="${esc(i?.name || '')}"></label>
    <label>Category<select id="f-cat" name="cat"><option value="">No category</option>${state.categories.map((c) => `<option value="${esc(c.id)}"${c.id === preset ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="+new">Create a new category…</option></select></label>
    <label id="newcat" hidden>New category name<input id="f-newcat" name="newcat" maxlength="60"></label>
    ${buyChoice(pack || buyPack)}
    <div class="two"><label data-buy="one">Costs you<input id="f-cost" name="cost" ${cents} value="${i ? L.round2(i.cost) : ''}"></label>
    <label data-buy="pack">A full pack costs you<input id="f-packcost" name="packcost" ${cents} value="${pack ? L.packCost(i) : ''}"></label>
    <label data-buy="pack">How many are inside<input id="f-size" name="size" ${whole} min="2" value="${pack || ''}"></label>
    <label><span data-buy="one">You sell at</span><span data-buy="pack">You sell one for</span><input id="f-price" name="price" ${cents} value="${i ? i.price : ''}"></label></div>
    <p class="sum" id="sum" aria-live="polite"></p>
    <div class="two"><label data-buy="one">In stock now<input id="f-stock" name="stock" ${whole} min="0" value="${i ? i.stock : ''}"></label>
    <label data-buy="pack">Full packs you have<input id="f-packs" name="packs" ${whole} min="0" value="${pack ? Math.floor(i.stock / pack) : ''}"></label>
    <label data-buy="pack">Plus single ones<input id="f-loose" name="loose" type="number" step="1" inputmode="numeric" min="0" placeholder="0" value="${pack ? i.stock % pack || '' : ''}"></label>
    <label>Warn me when down to<input id="f-low" name="low" ${whole} min="0" value="${i ? i.low : 5}"></label></div>
    <p class="small dim" id="pieces" data-buy="pack" aria-live="polite"></p>
    ${actions('Save item', i ? `<button type="button" class="left" data-act="delete" data-id="${esc(i.id)}">Delete</button>` : '<button class="left" name="more" value="1">Save and add another</button>')}</form>`,
  (f, pressed) => {
    const name = f.name.value.trim(); if (!name) throw new Error('Give the item a name.');
    let categoryId = f.cat.value;
    if (categoryId === '+new') categoryId = addCategory(f.newcat.value).id;
    const cost = typedCost(f, i), size = f.buy.value === 'pack' ? +f.size.value : undefined, stock = piecesIn(f), counted = stock !== had;
    const data = { name, categoryId, cost, price: L.round2(+f.price.value), stock, low: +f.low.value };
    // Only what the person changed in the form, so a change made meanwhile on another screen is not undone.
    if (i) {
      const live = itemById(id); if (!live || live.deleted) throw new Error('This item was deleted on another screen.');
      const touched = { name: f.name.value !== f.name.defaultValue, categoryId: categoryId !== preset, cost: cost !== i.cost, price: data.price !== i.price, stock: counted, low: f.low.value !== f.low.defaultValue };
      for (const k in touched) if (touched[k]) live[k] = data[k];
      if (size !== (pack || undefined)) { if (size) live.pack = size; else delete live.pack; }
    } else state.items.push({ id: L.uid(), ...data, ...(size && { pack: size }), createdAt: Date.now() });
    close(); save(i && counted ? [id] : undefined); toast(i ? 'Item saved' : `${name} added`);
    if (pressed?.name === 'more') { editItem(undefined, categoryId, size); $('#f-name').focus(); }
  });
  const f = dlg.querySelector('form').elements;
  const sum = () => { if (f.buy.value === 'pack') packSum(); else oneSum(); pesewas(); };
  const oneSum = () => {
    const has = f.cost.value !== '' && f.price.value !== '', p = +f.price.value - +f.cost.value;
    $('#sum').textContent = !has ? 'Type what one costs you and what you sell it for. You will see your profit here.'
      : p < 0 ? `You would lose ${money(-p)} on each one.` : p === 0 ? 'You make no profit at this price.' : `You make ${money(p)} on each one sold.`;
  };
  const packSum = () => {
    const size = +f.size.value, has = f.packcost.value !== '' && f.price.value !== '' && size > 1, p = L.round2(+f.price.value * size - +f.packcost.value);
    $('#sum').textContent = !has ? 'Type what a full pack costs you, how many are inside and what you sell one for.'
      : p < 0 ? `You would lose ${money(-p)} on a full pack.` : p === 0 ? 'You make no profit at this price.'
      : `Sell a full pack and you make ${money(p)}. That is ${Math.abs(L.round2(p / size) * size - p) < 0.001 ? '' : 'about '}${money(p / size)} on each one.`;
    $('#pieces').textContent = size > 1 && f.packs.value !== '' ? `That is ${count(piecesIn(f))} to sell one by one.` : '';
  };
  // The stock already counted is carried over when the pack size or the way of buying changes, until new numbers are typed.
  let stock = had, inPacks = false;
  const carry = () => {
    if (f.buy.value === 'pack' && !inPacks && stock !== null && +f.size.value > 1) { f.packs.value = Math.floor(stock / f.size.value); f.loose.value = stock % f.size.value || ''; }
    if (f.buy.value === 'one' && stock !== null) f.stock.value = stock;
    sum();
  };
  // Typing 50 for 50 pesewas is an easy slip that would make every profit wrong.
  const pesewas = () => {
    const price = +f.price.value, each = f.buy.value === 'pack' ? +f.packcost.value / +f.size.value : +f.cost.value;
    if (state.currency === 'GHS' && Number.isInteger(price) && price >= 5 && price < 100 && each > 0 && each * 10 < price) $('#sum').textContent += ` If you meant ${price} pesewas, type ${(price / 100).toFixed(2)}.`;
  };
  f.cost.oninput = f.price.oninput = f.packcost.oninput = sum;
  f.stock.oninput = () => { stock = f.stock.value === '' ? null : +f.stock.value; inPacks = false; };
  f.packs.oninput = f.loose.oninput = () => { inPacks = true; stock = +f.size.value > 1 ? piecesIn(f) : null; sum(); };
  f.size.oninput = () => { if (inPacks) stock = piecesIn(f); carry(); };
  onBuyChoice(f, carry);
  f.cat.onchange = () => { const n = f.cat.value === '+new'; $('#newcat').hidden = !n; f.newcat.required = n; if (n) f.newcat.focus(); };
  sum();
}

/* ---- Selling: find items, tap to add them, save once ---- */
const basket = new Map(); // item id -> { qty, price } as typed
let sellCat = 'all', sellSearch = '', saleDay = '', cash = '', basketOpen = false;
const COLOURS = ['#1d5fc4', '#b8470f', '#00705a', '#855600', '#b02a6b', '#0b6b1c', '#5a3fd0', '#b3292a'];
const colourOf = (id) => { const n = state.categories.findIndex((c) => c.id === id); return n < 0 ? '#5c5f66' : COLOURS[n % COLOURS.length]; };

/* Categories as cards. note(id) is the small line under each name. */
function categoryCards(act, chosen, note) {
  const live = L.liveItems(state);
  const all = [['all', 'All items'], ...state.categories.map((c) => [c.id, c.name]), ...(live.some((i) => !i.categoryId) ? [['', 'No category']] : [])];
  return `<div class="cards" role="group" aria-label="Categories">${all.map(([id, name]) => `<button class="card" data-act="${act}" data-id="${esc(id)}" aria-pressed="${id === chosen}">
    <span class="badge" style="background:${id === 'all' ? 'var(--brand)' : colourOf(id)}" aria-hidden="true">${id === 'all' ? '★' : esc([...name][0].toUpperCase())}</span><span><b>${esc(name)}</b><span class="small dim">${note(id)}</span></span></button>`).join('')}</div>`;
}
const itemsIn = (id) => { const n = L.liveItems(state).filter((i) => id === 'all' || i.categoryId === id).length; return `${count(n)} ${n === 1 ? 'item' : 'items'}`; };

function sellPage() {
  if (!L.liveItems(state).length) return `<div class="empty"><h2>Nothing to sell yet</h2><p class="dim">Add your items first, then selling them takes a tap.</p><button class="main" data-act="edit">Add an item</button></div>`;
  if (sellCat !== 'all' && sellCat !== '' && !state.categories.some((c) => c.id === sellCat)) sellCat = 'all';
  return `<h1 class="sr">Sell</h1><div class="till"><section class="pick">
      <input class="find" id="find" type="search" enterkeyhint="done" autocomplete="off" placeholder="Search items" aria-label="Search items to sell" value="${esc(sellSearch)}">
      <div id="picker">${picker()}</div></section>
    <aside class="basket" id="basket" aria-label="This sale">${basketView()}</aside></div>`;
}
let soldRecently = { of: null, map: null };
function bestSellers() { // worked out once for each version of the shop, not on every key press
  if (soldRecently.of !== state.sales || soldRecently.n !== state.sales.length) soldRecently = { of: state.sales, n: state.sales.length, map: new Map(L.report(state, 30, Date.now()).best.map((b) => [b.item.id, b.units])) };
  return soldRecently.map;
}
function matches() {
  const typed = sellSearch.trim(), found = L.find(state, typed, bestSellers()).filter((i) => typed || sellCat === 'all' || i.categoryId === sellCat);
  return [...found.filter((i) => i.stock > 0), ...found.filter((i) => i.stock <= 0)];
}
function picker() {
  const list = matches(), shown = list.slice(0, 60), typed = sellSearch.trim();
  return `${typed || state.categories.length === 0 ? '' : categoryCards('sellcat', sellCat, itemsIn)}
    ${list.length ? `<div class="tiles">${shown.map((i) => { const n = basket.get(i.id); return `<div class="tile${n ? ' in' : ''}" style="--c:${colourOf(i.categoryId)}">
      <button class="add" data-act="add" data-id="${esc(i.id)}"${i.stock > 0 ? '' : ' disabled'}><b>${esc(i.name)}</b><span>${money(i.price)}</span><span class="small ${i.stock <= i.low ? 'bad' : 'dim'}">${i.stock > 0 ? count(i.stock) + ' left' : 'Sold out'}</span></button>
      ${n ? `<span class="n-in"><button data-act="less" data-id="${esc(i.id)}" aria-label="One less ${esc(i.name)}">−</button><span aria-label="In this sale">${esc(n.qty || 0)}</span></span>` : ''}</div>`; }).join('')}</div>
      ${list.length > shown.length ? `<p class="dim">${count(list.length - shown.length)} more. Type a name to find them.</p>` : ''}`
    : `<p class="dim">No item matches "${esc(typed)}".</p>`}`;
}
const basketSum = () => { let n = 0, total = 0; for (const b of basket.values()) { n += +b.qty || 0; total += (+b.qty || 0) * (+b.price || 0); } return { n, total: L.round2(total) }; };
function basketView() {
  const { n, total } = basketSum(), today = isoDay(Date.now());
  return `<div class="lines${basketOpen ? ' open' : ''}"><div class="head"><h2>This sale</h2>${basket.size ? '<button class="link" data-act="emptybasket">Clear</button>' : ''}</div>
    ${basket.size ? `<ul>${[...basket].map(([id, b]) => { const i = itemById(id), e = esc(id), name = esc(i?.name || 'Deleted item'); return `<li><div class="name"><b>${name}</b><span class="n" id="line-${e}">${money((+b.qty || 0) * (+b.price || 0))}</span></div>
      <div class="row"><button data-act="less" data-id="${e}" aria-label="One less ${name}">−</button><input class="qty" id="qty-${e}" data-line="qty" data-id="${e}" type="number" inputmode="numeric" min="1" step="1" value="${esc(b.qty)}" aria-label="How many ${name}"><button data-act="add" data-id="${e}" aria-label="One more ${name}">+</button>
      <span class="dim">at</span><input class="each" id="price-${e}" data-line="price" data-id="${e}" type="number" inputmode="decimal" min="0" step="any" value="${esc(b.price)}" aria-label="Price of each ${name}"></div></li>`; }).join('')}</ul>
      <div class="two"><label>Cash given<input id="cash" type="number" inputmode="decimal" min="0" step="any" placeholder="Optional" value="${esc(cash)}"></label><label>Date<input id="sale-day" type="date" max="${today}" value="${saleDay || today}"></label></div><p id="change" class="change" aria-live="polite">${change()}</p>`
    : '<p class="dim">Tap an item to add it.</p>'}</div>
    <div class="pay"${basket.size ? '' : ' hidden'}><p class="error" id="sale-error" role="alert"></p><button class="total" data-act="basket" aria-expanded="${basketOpen}"><span class="small" id="sale-count">${count(n)} ${n === 1 ? 'item' : 'items'}</span><b id="sale-total">${money(total)}</b></button><button class="main" data-act="finish">Save sale</button></div>`;
}
function change() {
  if (cash === '') return '';
  const left = L.round2(+cash - basketSum().total);
  return left < 0 ? `${money(-left)} still to pay` : `Give back ${money(left)}`;
}
function drawSale() { if (page() !== 'sell' || !$('#picker')) return render(); const at = $('.cards')?.scrollLeft; keepFocus(() => { $('#picker').innerHTML = picker(); $('#basket').innerHTML = basketView(); }); if (at) $('.cards')?.scrollTo(at, 0); }
function readyToSearch() { if (matchMedia('(pointer:fine)').matches) $('#find')?.focus({ preventScroll: true }); } // on a phone this would pop the keyboard up over the items

function addToSale(id) {
  const i = itemById(id); if (!i) return;
  const line = basket.get(id), n = (line ? +line.qty || 0 : 0) + 1;
  if (n > i.stock) return toast(i.stock > 0 ? `Only ${count(i.stock)} of ${i.name} left` : `${i.name} is sold out`);
  basket.set(id, line ? { ...line, qty: String(n) } : { qty: '1', price: String(i.price) });
  if (page() !== 'sell') { location.hash = 'sell'; return; }
  const searched = sellSearch !== ''; sellSearch = ''; if ($('#find')) $('#find').value = '';
  drawSale(); if (searched) readyToSearch();
}
function finishSale() {
  try {
    const now = Date.now(), today = isoDay(now), [y, m, d] = (saleDay || today).split('-').map(Number);
    const at = !saleDay || saleDay === today ? now : new Date(y, m - 1, d, 12).getTime();
    if (!(at >= 0) || at > now) throw new Error('Choose today or an earlier date.');
    const { total } = basketSum();
    const made = L.sellMany(state, [...basket].map(([itemId, b]) => ({ itemId, qty: +b.qty, price: b.price === '' ? NaN : L.round2(+b.price) })), at);
    emptySale(); save(); scrollTo(0, 0); readyToSearch();
    toast(`Sale saved: ${money(total)}`, () => made.forEach((x) => L.undoSale(state, x.id)));
  } catch (err) { $('#sale-error').textContent = err.message; }
}
function emptySale() { basket.clear(); cash = ''; saleDay = ''; basketOpen = false; sellSearch = ''; }

/* Redraws without losing the box the person is typing in. */
function keepFocus(draw) {
  const el = document.activeElement, id = el?.id, spot = el?.selectionStart;
  draw();
  if (!id || document.activeElement?.id === id || !/^(INPUT|SELECT)$/.test(el.tagName)) return;
  const again = document.getElementById(id);
  if (again) { again.focus({ preventScroll: true }); try { if (spot !== null) again.setSelectionRange(spot, spot); } catch {} }
}

function restockForm(id) {
  const i = itemById(id), pack = L.packOf(i);
  openDialog(`Add stock: ${i.name}`, `<form autocomplete="off"><p class="dim">You have ${count(i.stock)} now.</p>
    ${buyChoice(pack)}
    <div class="two"><label data-buy="one">How many arrived<input id="r-qty" name="stock" ${whole} min="1"></label>
    <label data-buy="one">Cost of each one<input id="r-cost" name="cost" ${cents} value="${L.round2(i.cost)}"></label>
    <label data-buy="pack">How many packs arrived<input id="r-packs" name="packs" ${whole} min="1"></label>
    <label data-buy="pack">A full pack cost you<input id="r-packcost" name="packcost" ${cents} value="${pack ? L.packCost(i) : ''}"></label>
    <label data-buy="pack">How many are inside<input id="r-size" name="size" ${whole} min="2" value="${pack || ''}"></label></div>
    <p class="sum" id="sum" aria-live="polite"></p>${actions('Add stock')}</form>`,
  (f) => {
    const live = L.restock(state, { itemId: id, qty: piecesIn(f), cost: typedCost(f, i) });
    if (f.buy.value === 'pack') live.pack = +f.size.value;
    close(); save(); toast(`${live.name}: ${count(live.stock)} in stock`);
  });
  const f = dlg.querySelector('form').elements;
  const sum = () => { const n = piecesIn(f); $('#sum').textContent = n > 0 ? `This adds ${count(n)}. You will have ${count(i.stock + n)}.` : 'Type how many arrived.'; };
  f.stock.oninput = f.packs.oninput = f.size.oninput = sum;
  onBuyChoice(f, sum); sum();
  (pack ? f.packs : f.stock).focus();
}

function addCategory(raw, except) {
  const name = raw.trim();
  if (!name) throw new Error('Give the category a name.');
  if (state.categories.some((c) => c.id !== except && c.name.toLowerCase() === name.toLowerCase())) throw new Error(`You already have a category called ${name}.`);
  if (except) { const c = state.categories.find((x) => x.id === except); c.name = name; return c; }
  const c = { id: L.uid(), name }; state.categories.push(c); return c;
}
function categoriesForm() {
  openDialog('Categories', `<ul class="catlist">${state.categories.map((c) => `<li><input value="${esc(c.name)}" data-cat="${esc(c.id)}" maxlength="60" aria-label="Category name"><button data-act="delcat" data-id="${esc(c.id)}" aria-label="Delete ${esc(c.name)}">Delete</button></li>`).join('')}</ul>
    <form autocomplete="off"><label>New category<input id="c-new" name="name" required maxlength="60" placeholder="For example: Shoes"></label>
    <p class="error" role="alert"></p><div class="actions"><button type="button" data-act="close">Done</button><button class="main">Add category</button></div></form>`,
  (f) => { addCategory(f.name.value); save(); categoriesForm(); $('#c-new').focus(); });
  dlg.querySelectorAll('[data-cat]').forEach((el) => { el.onchange = () => {
    try { addCategory(el.value, el.dataset.cat); dlg.querySelector('.error').textContent = ''; save(); }
    catch (err) { el.value = catName(el.dataset.cat); dlg.querySelector('.error').textContent = err.message; }
  }; });
}

function settings() {
  const list = CURRENCIES.includes(state.currency) ? CURRENCIES : [state.currency, ...CURRENCIES];
  openDialog('Backup and settings', `<form><label>Currency<select id="set-cur" name="cur">${list.map((c) => `<option${c === state.currency ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
    ${mode === 'account' ? `<div class="danger"><p>Signed in as <b>${esc(user.email)}</b><br><span class="small dim">Your inventory is online and shows on every device where you sign in.</span></p><button type="button" data-act="signout">Sign out</button></div>`
    : `<p>Your data lives only in this browser. ${onWeb ? 'Sign in with Google to see it on all your devices.</p><p><button type="button" data-act="welcome">Sign in</button>' : `To see it on all your devices, download a backup here, then open <a href="${SITE}">the online version</a>, sign in and restore it there.`}</p>`}
    <p>You can also download an Excel backup to keep.</p>
    <div class="row"><button type="button" data-act="backup">Download Excel backup</button><button type="button" data-act="restore">Restore a backup</button></div>
    <div class="danger"><p><b>Clear all data</b><br><span class="small dim">Deletes every item, category and sale ${mode === 'account' ? 'from your account and all your devices' : 'from this browser'} and frees the space.</span></p><button type="button" class="red" data-act="wipe">Clear all data</button></div>${actions('Save')}</form>`,
  (f) => { state.currency = f.cur.value; state.currencyChosen = true; close(); save(); });
}
function wipeForm() {
  openDialog('Clear all data?', `<form><p>This permanently deletes ${count(L.liveItems(state).length)} items, ${count(state.categories.length)} categories and ${count(state.sales.length)} sales ${mode === 'account' ? 'from your account, on every device' : 'from this browser'}. It cannot be undone.</p>
    <p>If you might want them later, download a backup first.</p><div><button type="button" data-act="backup">Download Excel backup</button></div>
    <p class="error" role="alert"></p><div class="actions"><button type="button" data-act="close">Cancel</button><button class="main red">Delete everything</button></div></form>`, wipe);
}
function wipe() {
  const currency = state.currency;
  // Includes any unreadable copies that were set aside.
  try { Object.keys(localStorage).filter((k) => k === KEY || k.startsWith(KEY + '-unreadable-')).forEach((k) => localStorage.removeItem(k)); } catch {}
  emptySale(); state = { ...L.emptyState(), currency }; blocked = ''; filter = 'all'; search = '';
  close(); location.hash = 'items';
  if (mode === 'account') { keepGuest(state); base = copy(state); shop.wipe(currency).catch(notSaved); render(); } else save(); toast('All data cleared');
}

/* ---- The online account ---- */
function notSaved(e) { blocked = `The last change could not be saved to your account (${e.code || e.message}). Download a backup now so you don't lose anything, then refresh the page.`; render(); }
const keepGuest = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
const flags = {}; // also kept here, in case the browser refuses to store them
function flag(key, on) {
  if (on !== undefined) { flags[key] = on; try { if (on) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch {} return on; }
  try { return localStorage.getItem(key) === '1' || !!flags[key]; } catch { return !!flags[key]; }
}
const remember = (on) => { flag(SIGNED_IN, on); if (on) flag(NO_ACCOUNT, false); };
const wasSignedIn = () => flag(SIGNED_IN);

/* Back to the data in this browser, with a reason. Nothing in it has been touched. */
function useBrowser(why) { mode = 'guest'; if (shop) shop.close(); shop = null; offered = false; state = load(); if (why) blocked = why; render(); }

async function startOnline() {
  if (!onWeb) return;
  if (wasSignedIn()) { mode = 'loading'; setTimeout(() => { slow = true; if (mode === 'loading') render(); }, 12000); }
  try {
    const c = await import('./cloud.js');
    if (wasSignedIn()) c.warmUp(); // fetch sign-in and storage together, not one after the other
    await c.watchUser((u) => {
      if (user && u?.uid !== user.uid) { if (!u) remember(false); return location.reload(); } // signed out, here or in another tab
      if (u) { if (!user) openAccount(u); } else { remember(false); if (mode === 'loading') useBrowser(); }
    });
    cloud = c; if (mode === 'guest') render();
  } catch { googleFailed = true; if (mode === 'loading') slow = true; render(); }
}
async function openAccount(u) {
  user = u; remember(true); mode = 'loading'; if (dlg.open) close(); render();
  setTimeout(() => { slow = true; if (mode === 'loading') render(); }, 12000);
  let creating = false;
  try {
    shop = await cloudReady().then((c) => c.openShop('users/' + u.uid, (s, info) => {
      status = info;
      if (!info.exists) { // a new account, or a device that has not reached the server yet
        if (info.confirmed && !creating) { creating = true; shop.push({ ...s, currencyChosen: false }, { ...s, currency: load().currency }).catch(failed); }
        return;
      }
      const first = mode !== 'account', same = !first && JSON.stringify(s) === JSON.stringify(state);
      state = s; base = copy(s); mode = 'account';
      if (same) showStatus(); else { render(); if (first && page() === 'sell') readyToSearch(); } // most updates only say "saved", so leave the page alone
      if (info.confirmed && !offered) { offered = true; offerGuest(); }
    }, failed));
  } catch (e) { failed(e); }
  function failed(e) {
    if (mode === 'account') return notSaved(e);
    useBrowser(`You are signed in, but your online storage could not be opened (${e.code || e.message}). For now, what you add is saved in this browser. Refresh the page to try again.`);
  }
}
const cloudReady = () => import('./cloud.js');

/* First time on a device: bring along what was already entered in this browser. */
function offerGuest() {
  if (dlg.open) return dlg.addEventListener('close', () => setTimeout(offerGuest), { once: true });
  let guest = null;
  try { const text = localStorage.getItem(KEY); if (text) guest = L.parseBackup(text); } catch { return; }
  if (guest) L.removeExamples(guest);
  if (!guest || !(guest.items.length || guest.categories.length || guest.sales.length)) return keepGuest(L.emptyState());
  const n = L.liveItems(guest).length;
  openDialog('Add what is in this browser?', `<form><p>This browser has ${count(n)} ${n === 1 ? 'item' : 'items'} and ${count(guest.sales.length)} ${guest.sales.length === 1 ? 'sale' : 'sales'} from before you signed in. Add them to your account so they show on all your devices?</p>
    <p class="error" role="alert"></p><div class="actions"><button type="button" data-act="close">Not now</button><button class="main">Add them</button></div></form>`, () => {
    const from = base; state = L.combine(state, guest); base = copy(state); close(); render();
    // The browser's copy goes only after the server has everything.
    shop.push(from, base).then(() => { keepGuest(L.emptyState()); toast('Added to your account'); }, notSaved);
  });
}
async function signIn() {
  blocked = '';
  try { await cloud.signIn(); } catch (e) {
    const code = e.code || '';
    if (/popup-closed|cancelled-popup/.test(code)) return render();
    blocked = /popup-blocked/.test(code) ? 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.'
      : /network/.test(code) ? 'Could not reach Google. Check your internet connection, then try again.'
      : `Google sign-in did not work (${code || e.message}).`;
    render();
  }
}
async function signOut() {
  if (status.waiting) { const why = 'Some changes have not been uploaded yet. Connect to the internet first, or they would be lost.'; if (dlg.open) dlg.querySelector('.error').textContent = why; else toast(why); return; }
  shop.close(); mode = 'loading'; if (dlg.open) close(); render();
  try { await cloud.signOut(); remember(false); } catch {}
  location.reload();
}
['online', 'offline'].forEach((n) => window.addEventListener(n, () => { if (mode === 'account') render(); }));

/* ---- Installing as an app ---- */
let installPrompt = null;
const isApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const onWeb = location.protocol.startsWith('http');
function showInstall() { $('#install').hidden = !onWeb || isApp(); }
function installForm() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  openDialog('Save as an app', `<p style="margin-top:12px">${ios ? 'Tap the Share button in your browser, then choose <b>Add to Home Screen</b>.' : 'Open your browser\'s menu and choose <b>Install app</b> or <b>Add to Home screen</b>. If you don\'t see it, try Chrome or Edge.'}</p>
    <div class="actions" style="margin-top:20px"><button class="main" data-act="close">OK</button></div>`);
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; showInstall(); });
window.addEventListener('appinstalled', () => { installPrompt = null; $('#install').hidden = true; toast('Saved as an app'); });
if (onWeb && 'serviceWorker' in navigator) {
  // The site opens from the copy on the device, which is instant. When a newer version has arrived, switch to it.
  const updating = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) { newVersion = true; freshStart(); } });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
/* Never in the middle of a sale, a form or typing. */
function freshStart() {
  if (!newVersion || dlg.open || basket.size || undo || (document.activeElement?.tagName === 'INPUT' && document.activeElement.value)) return;
  newVersion = false; location.reload();
}

function backup() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([Xlsx.write(L.toSheets(state, Date.now()))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `inventory-backup-${isoDay(Date.now())}.xlsx`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
$('#restore-file').onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let next;
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) { // "PK": an Excel file
      let sheets;
      try { sheets = await Xlsx.read(bytes); } catch { throw new Error('That Excel file could not be read.'); }
      next = L.fromSheets(sheets);
    } else next = L.parseBackup(new TextDecoder().decode(bytes)); // backups from the first version
    L.removeExamples(next);
    ask('Restore this backup?', `It holds ${count(next.items.filter((i) => !i.deleted).length)} items and ${count(next.sales.length)} sales, and replaces everything here now.`, 'Restore', () => { state = next; blocked = ''; save(true); toast('Backup restored'); });
  } catch (err) { dlg.querySelector('.error').textContent = err.message; }
};

const acts = {
  sell: (id) => { if (id) return addToSale(id); if (page() === 'sell') $('#find')?.focus(); else location.hash = 'sell'; },
  add: addToSale, finish: finishSale,
  less: (id) => { const b = basket.get(id); if (!b) return; if (+b.qty > 1) b.qty = String(+b.qty - 1); else basket.delete(id); drawSale(); },
  sellcat: (id) => { sellCat = id; drawSale(); },
  basket: () => { basketOpen = !basketOpen; drawSale(); },
  emptybasket: () => { emptySale(); drawSale(); },
  edit: (id) => editItem(id), restock: restockForm, categories: categoriesForm, settings, close, backup,
  tryit: () => { flag(NO_ACCOUNT, true); blocked = ''; location.hash = 'overview'; render(); scrollTo(0, 0); },
  welcome: () => { if (dlg.open) close(); flag(NO_ACCOUNT, false); render(); scrollTo(0, 0); $('.google')?.focus(); },
  wipe: wipeForm, signin: signIn, signout: signOut, reload: () => location.reload(),
  install: async () => { if (!installPrompt) return installForm(); const p = installPrompt; installPrompt = null; await p.prompt(); },
  restore: () => $('#restore-file').click(),
  allitems: () => { allItems = true; $('#rows').innerHTML = itemRows(); },
  filter: (id) => { filter = id; search = ''; allItems = false; render(); },
  undo: () => { const fn = undo; toast('Undone'); if (fn) { fn(); save(); } },
  unsell: (id) => { const x = state.sales.find((s) => s.id === id); ask('Remove this sale?', `The ${count(x.qty)} sold will go back into stock.`, 'Remove sale', () => { L.undoSale(state, id); save(); }); },
  delete: (id) => ask(`Delete ${itemById(id).name}?`, 'It disappears from your items. Money from its past sales stays in your totals.', 'Delete item', () => { L.removeItem(state, id); save(); }),
  delcat: (id) => { const n = L.liveItems(state).filter((i) => i.categoryId === id).length;
    ask(`Delete ${catName(id)}?`, n ? `Its ${n} ${n === 1 ? 'item' : 'items'} will be kept and moved to "No category", along with their past sales.` : 'Any past sales in it will show under "No category".', 'Delete category', () => { L.removeCategory(state, id); save(); categoriesForm(); }); },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && (mode !== 'loading' || b.dataset.act === 'reload')) acts[b.dataset.act](b.dataset.id); });
document.addEventListener('change', (e) => { if (e.target.id === 'period') { days = +e.target.value; render(); $('#period').focus(); } });
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'search') { search = el.value; $('#rows').innerHTML = itemRows(); }
  if (el.id === 'find') { sellSearch = el.value; $('#picker').innerHTML = picker(); }
  if (el.id === 'sale-day') saleDay = el.value;
  if (el.id === 'cash') cash = el.value;
  if (el.dataset.line) { const b = basket.get(el.dataset.id); b[el.dataset.line] = el.value; $('#line-' + el.dataset.id).textContent = money((+b.qty || 0) * (+b.price || 0)); }
  if (el.dataset.line || el.id === 'cash') {
    const { n, total } = basketSum();
    $('#sale-count').textContent = `${count(n)} ${n === 1 ? 'item' : 'items'}`; $('#sale-total').textContent = money(total); $('#change').textContent = change(); $('#sale-error').textContent = '';
  }
});
// Enter adds the first match, so a sale can be typed without touching the mouse.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.target.id !== 'find' || e.isComposing) return;
  e.preventDefault();
  const first = sellSearch.trim() && matches().find((i) => i.stock > 0);
  if (first) { addToSale(first.id); $('#find')?.focus(); }
});
window.addEventListener('hashchange', () => { render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); if (page() === 'sell') readyToSearch(); });
// Two tabs open: pick up what the other one saved, so neither overwrites the other.
window.addEventListener('storage', (e) => { if (mode === 'guest' && e.key === KEY && e.newValue) { if (dlg.open) close(); state = load(); render(); } });

state = load();
startOnline();
render();
showInstall();
}
