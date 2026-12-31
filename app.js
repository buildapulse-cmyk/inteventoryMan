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
let state, blocked = '', days = 30, filter = 'all', search = '', undo = null, toastTimer;

function load() {
  let text = null;
  try { text = localStorage.getItem(KEY); } catch { blocked = 'This browser is not letting the site save anything. Changes will be lost when you close the page.'; }
  if (text === null) return L.examples(Date.now());
  try { return L.parseBackup(text); } catch {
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

const money = (n) => new Intl.NumberFormat(undefined, { style: 'currency', currency: state.currency, currencyDisplay: 'narrowSymbol' }).format(n === 0 ? 0 : n);
const count = (n) => n.toLocaleString();
const catName = (id) => state.categories.find((c) => c.id === id)?.name || 'No category';
const itemById = (id) => state.items.find((i) => i.id === id);
const sortedItems = () => L.liveItems(state).sort((a, b) => a.name.localeCompare(b.name));
const isoDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const page = () => (['overview', 'items', 'sales'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview');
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
    <div>Profit<b class="${r.total.profit < 0 ? 'bad' : ''}">${money(r.total.profit)}</b><span class="small dim">${r.total.revenue > 0 ? Math.round(r.total.profit / r.total.revenue * 100) + '% of sales' : 'Sales minus what items cost you'}</span></div>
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
  const list = sortedItems().filter((i) => (filter === 'all' || i.categoryId === filter) && i.name.toLowerCase().includes(search.trim().toLowerCase()));
  if (!list.length) return '<p class="dim">No items match.</p>';
  return `<table><thead><tr><th>Item</th><th>Category</th><th class="n">Costs you</th><th class="n">You sell at</th><th class="n">Profit each</th><th class="n">In stock</th><th></th></tr></thead><tbody>${list.map((i) => `<tr>
    <td class="wide"><b>${esc(i.name)}</b></td><td data-l="Category">${esc(catName(i.categoryId))}</td>
    <td class="n" data-l="Costs you">${money(i.cost)}</td><td class="n" data-l="You sell at">${money(i.price)}</td>
    <td class="n ${i.price < i.cost ? 'bad' : ''}" data-l="Profit each">${money(i.price - i.cost)}</td>
    <td class="n" data-l="In stock">${count(i.stock)}${i.stock <= i.low ? `<span class="tag">${i.stock ? 'Low' : 'Sold out'}</span>` : ''}</td>
    <td class="wide"><div class="row"><button data-act="sell" data-id="${esc(i.id)}" aria-label="Sell ${esc(i.name)}"${i.stock ? '' : ' disabled'}>Sell</button><button data-act="restock" data-id="${esc(i.id)}" aria-label="Add stock of ${esc(i.name)}">Add stock</button><button data-act="edit" data-id="${esc(i.id)}" aria-label="Edit ${esc(i.name)}">Edit</button></div></td></tr>`).join('')}</tbody></table>`;
}
function items() {
  if (filter !== 'all' && filter !== '' && !state.categories.some((c) => c.id === filter)) filter = 'all';
  const live = L.liveItems(state);
  const chips = [['all', 'All'], ...state.categories.map((c) => [c.id, c.name]), ...(live.some((i) => !i.categoryId) ? [['', 'No category']] : [])];
  return `<div class="head"><h1>Items</h1><div class="row"><button data-act="categories">Edit categories</button><button class="main" data-act="edit">Add an item</button></div></div>
  ${live.length ? `<div class="chips" role="group" aria-label="Show category">${chips.map(([id, t]) => `<button data-act="filter" data-id="${esc(id)}" aria-pressed="${id === filter}">${esc(t)}</button>`).join('')}</div>
    <input class="search" id="search" type="search" placeholder="Find an item" aria-label="Find an item" value="${esc(search)}"><div id="rows">${itemRows()}</div>`
  : `<div class="empty"><h2>${state.categories.length ? 'Add your first item' : 'Start with a category'}</h2><p class="dim">${state.categories.length ? 'Enter what it costs you and the site works out a selling price.' : 'For example Shoes, Drinks or Phone cases. Then put your items in it.'}</p>
    <button class="main" data-act="${state.categories.length ? 'edit' : 'categories'}">${state.categories.length ? 'Add an item' : 'Create a category'}</button></div>`}`;
}

function sales() {
  const list = [...state.sales].sort((a, b) => b.at - a.at), shown = list.slice(0, 200);
  return `<div class="head"><h1>Sales</h1><button class="main" data-act="sell">Record a sale</button></div>
  ${list.length ? `<table><thead><tr><th>Date</th><th>Item</th><th class="n">Sold</th><th class="n">Price each</th><th class="n">Total</th><th class="n">Profit</th><th></th></tr></thead><tbody>${shown.map((x) => {
    const p = x.qty * (x.price - x.cost), name = itemById(x.itemId)?.name || 'Deleted item';
    return `<tr><td data-l="Date">${new Date(x.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</td><td><b>${esc(name)}</b></td><td class="n" data-l="Sold">${count(x.qty)}</td><td class="n" data-l="Price each">${money(x.price)}</td><td class="n" data-l="Total">${money(x.qty * x.price)}</td><td class="n ${p < 0 ? 'bad' : ''}" data-l="Profit">${money(p)}</td><td class="wide"><div class="row"><button data-act="unsell" data-id="${esc(x.id)}" aria-label="Remove sale of ${esc(name)}">Remove</button></div></td></tr>`;
  }).join('')}</tbody></table>${list.length > shown.length ? `<p class="dim">Showing the latest 200 of ${count(list.length)} sales. All of them count in your totals.</p>` : ''}`
  : '<div class="empty"><h2>No sales yet</h2><p class="dim">When you sell something, record it here. Stock and profit update by themselves.</p></div>'}`;
}

function render() {
  $('#where').textContent = mode === 'account' ? (navigator.onLine === false ? 'Offline. Changes will upload when the internet is back.' : status.waiting ? 'Saving to your account…' : 'Saved to your account.')
    : mode === 'guest' ? 'Your data is saved in this browser, on this device.' : '';
  const welcome = mode === 'guest' && onWeb && !user && !flag(NO_ACCOUNT);
  document.body.classList.toggle('welcome', welcome);
  if (welcome) {
    const mine = state.items.filter((i) => !i.demo && !i.deleted).length;
    $('#notice').innerHTML = blocked ? `<div role="alert"><span>${esc(blocked)}</span></div>` : '';
    $('#main').innerHTML = window.welcomePage({ ready: !!cloud, failed: googleFailed, saved: mine ? `You have ${count(mine)} ${mine === 1 ? 'item' : 'items'} saved in this browser. Sign in and you can bring ${mine === 1 ? 'it' : 'them'} with you.` : '' });
    return;
  }
  if (mode === 'loading') {
    $('#notice').innerHTML = '';
    $('#main').innerHTML = `<div class="empty"><h2>Opening your inventory…</h2>${slow ? '<p class="dim">This is taking longer than usual. Check your internet connection.</p><button data-act="reload">Try again</button>' : ''}</div>`;
    return;
  }
  const typing = document.activeElement?.id === 'search' ? $('#search').selectionStart : null;
  const p = page();
  document.querySelectorAll('nav a').forEach((a) => (a.hash === '#' + p ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const demo = state.items.some((i) => i.demo);
  $('#notice').innerHTML = (blocked ? `<div role="alert"><span>${esc(blocked)}</span></div>` : '') +
    (demo || (onWeb && !user) ? `<div><span>${demo ? 'These are made-up examples so you can see how it works.' : 'You are not signed in, so this inventory is only on this device.'}</span><span class="row">${demo ? '<button data-act="clear">Clear examples</button>' : ''}${onWeb && !user ? '<button class="main" data-act="welcome">Sign in</button>' : ''}</span></div>` : '');
  $('#main').innerHTML = { overview, items, sales }[p]();
  if (typing !== null && $('#search')) { $('#search').focus(); $('#search').setSelectionRange(typing, typing); }
}

function toast(text, undoFn) {
  clearTimeout(toastTimer); undo = undoFn || null;
  $('#toast').innerHTML = `<span>${esc(text)}</span>${undo ? '<button data-act="undo">Undo</button>' : ''}`;
  toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; undo = null; }, 7000);
}

/* ---- Pop-up forms ---- */
const dlg = $('#dialog');
function openDialog(title, body, onSubmit) {
  dlg.innerHTML = `<h2 id="dialog-title">${esc(title)}</h2>${body}`;
  const form = dlg.querySelector('form');
  if (form) form.onsubmit = (e) => {
    e.preventDefault();
    try { onSubmit(form.elements); } catch (err) { dlg.querySelector('.error').textContent = err.message; }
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

function editItem(id) {
  const i = id ? itemById(id) : null;
  const preset = i ? i.categoryId : state.categories.some((c) => c.id === filter) ? filter : state.categories[0]?.id || '';
  const markup = i ? L.markupFromPrice(i.cost, i.price) : 50;
  openDialog(i ? 'Edit item' : 'Add an item', `<form autocomplete="off">
    <label>Item name<input id="f-name" name="name" required maxlength="100" value="${esc(i?.name || '')}"></label>
    <label>Category<select id="f-cat" name="cat"><option value="">No category</option>${state.categories.map((c) => `<option value="${esc(c.id)}"${c.id === preset ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="+new">Create a new category…</option></select></label>
    <label id="newcat" hidden>New category name<input id="f-newcat" name="newcat" maxlength="60"></label>
    <div class="three"><label>Costs you<input id="f-cost" name="cost" ${cents} value="${i ? L.round2(i.cost) : ''}"></label>
    <label>Markup %<input id="f-markup" name="markup" type="number" step="any" inputmode="decimal" value="${markup ?? ''}"></label>
    <label>You sell at<input id="f-price" name="price" ${cents} value="${i ? i.price : ''}"></label></div>
    <p class="sum" id="sum" aria-live="polite"></p>
    <div class="two"><label>In stock now<input id="f-stock" name="stock" ${whole} min="0" value="${i ? i.stock : ''}"></label>
    <label>Warn me when down to<input id="f-low" name="low" ${whole} min="0" value="${i ? i.low : 5}"></label></div>
    ${actions('Save item', i ? `<button type="button" class="left" data-act="delete" data-id="${esc(i.id)}">Delete</button>` : '')}</form>`,
  (f) => {
    const name = f.name.value.trim(); if (!name) throw new Error('Give the item a name.');
    let categoryId = f.cat.value;
    if (categoryId === '+new') categoryId = addCategory(f.newcat.value).id;
    // Leave the exact average cost alone unless the person typed a new one.
    const typed = +f.cost.value, cost = i && typed === L.round2(i.cost) ? i.cost : typed;
    const data = { name, categoryId, cost, price: L.round2(+f.price.value), stock: +f.stock.value, low: +f.low.value };
    // Only what the person changed in the form, so a change made meanwhile on another screen is not undone.
    if (i) {
      const live = itemById(id); if (!live || live.deleted) throw new Error('This item was deleted on another screen.');
      const touched = { name: f.name.value !== f.name.defaultValue, categoryId: categoryId !== preset, cost: cost !== i.cost, price: data.price !== i.price, stock: f.stock.value !== f.stock.defaultValue, low: f.low.value !== f.low.defaultValue };
      for (const k in touched) if (touched[k]) live[k] = data[k];
    } else state.items.push({ id: L.uid(), ...data, createdAt: Date.now() });
    close(); save(i && f.stock.value !== f.stock.defaultValue ? [id] : undefined); toast(i ? 'Item saved' : `${name} added`);
  });
  const f = dlg.querySelector('form').elements;
  const sum = () => {
    const has = f.cost.value !== '' && f.price.value !== '', p = +f.price.value - +f.cost.value;
    $('#sum').textContent = !has ? 'Type what it costs you. The selling price fills in from the markup, and you can change it.'
      : p < 0 ? `You would lose ${money(-p)} on each one.` : `You make ${money(p)} on each one sold.`;
  };
  const toPrice = () => { if (f.cost.value !== '' && f.markup.value !== '') f.price.value = Math.max(0, L.priceFromMarkup(+f.cost.value, +f.markup.value)); sum(); };
  f.cost.oninput = toPrice; f.markup.oninput = toPrice;
  f.price.oninput = () => { if (f.price.value !== '') f.markup.value = L.markupFromPrice(+f.cost.value, +f.price.value) ?? ''; sum(); };
  f.cat.onchange = () => { const n = f.cat.value === '+new'; $('#newcat').hidden = !n; f.newcat.required = n; if (n) f.newcat.focus(); };
  sum();
}

function sellForm(id) {
  const list = sortedItems().filter((i) => i.stock > 0);
  if (!list.length) return ask('Nothing in stock', 'Add an item with some stock before recording a sale.', 'Go to items', () => { location.hash = 'items'; });
  const first = list.find((i) => i.id === id) || list[0];
  openDialog('Record a sale', `<form autocomplete="off">
    <label>Item<select id="s-item" name="which">${list.map((i) => `<option value="${esc(i.id)}"${i === first ? ' selected' : ''}>${esc(i.name)} (${count(i.stock)} left)</option>`).join('')}</select></label>
    <div class="three"><label>How many<input id="s-qty" name="qty" ${whole} min="1" value="1"></label>
    <label>Price each<input id="s-price" name="price" ${cents} value="${first.price}"></label>
    <label>Date<input id="s-date" name="date" type="date" required max="${isoDay(Date.now())}" value="${isoDay(Date.now())}"></label></div>
    <p class="sum" id="sum" aria-live="polite"></p>${actions('Save sale')}</form>`,
  (f) => {
    const now = Date.now(), [y, m, d] = f.date.value.split('-').map(Number);
    const at = f.date.value === isoDay(now) ? now : new Date(y, m - 1, d, 12).getTime();
    if (!(at >= 0) || at > now) throw new Error('Choose today or an earlier date.');
    const sale = L.sell(state, { itemId: f.which.value, qty: +f.qty.value, price: L.round2(+f.price.value), at });
    close(); save();
    toast(`Sold ${count(sale.qty)} × ${itemById(sale.itemId).name}`, () => L.undoSale(state, sale.id));
  });
  const f = dlg.querySelector('form').elements;
  const sum = () => { const i = itemById(f.which.value), q = +f.qty.value, p = +f.price.value; $('#sum').textContent = `Total ${money(q * p)}, profit ${money(q * (p - i.cost))}`; };
  f.which.onchange = () => { f.price.value = itemById(f.which.value).price; sum(); };
  f.qty.oninput = sum; f.price.oninput = sum; sum();
  f.qty.focus(); f.qty.select();
}

function restockForm(id) {
  const i = itemById(id);
  openDialog(`Add stock: ${i.name}`, `<form autocomplete="off"><p class="dim">You have ${count(i.stock)} now.</p>
    <div class="two"><label>How many arrived<input id="r-qty" name="qty" ${whole} min="1"></label>
    <label>Cost of each one<input id="r-cost" name="cost" ${cents} value="${L.round2(i.cost)}"></label></div>
    <p class="small dim">If the cost changed, the site uses the average of your old and new stock.</p>${actions('Add stock')}</form>`,
  (f) => {
    const typed = +f.cost.value;
    L.restock(state, { itemId: id, qty: +f.qty.value, cost: typed === L.round2(i.cost) ? i.cost : typed });
    close(); save(); const live = itemById(id); toast(`${live.name}: ${count(live.stock)} in stock`);
  });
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
    : `<p>Your data lives only in this browser. ${onWeb ? 'Sign in with Google to see it on all your devices.' : `To see it on all your devices, download a backup here, then open <a href="${SITE}">the online version</a>, sign in and restore it there.`}</p>`}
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
  state = { ...L.emptyState(), currency }; blocked = ''; filter = 'all'; search = '';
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
      state = s; base = copy(s); mode = 'account'; render();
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
  if (status.waiting) { dlg.querySelector('.error').textContent = 'Some changes have not been uploaded yet. Connect to the internet first, or they would be lost.'; return; }
  shop.close(); mode = 'loading'; close(); render();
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
if (onWeb && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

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
    ask('Restore this backup?', `It holds ${count(next.items.filter((i) => !i.deleted).length)} items and ${count(next.sales.length)} sales, and replaces everything here now.`, 'Restore', () => { state = next; blocked = ''; save(true); toast('Backup restored'); });
  } catch (err) { dlg.querySelector('.error').textContent = err.message; }
};

const acts = {
  sell: sellForm, edit: editItem, restock: restockForm, categories: categoriesForm, settings, close, backup,
  tryit: () => { flag(NO_ACCOUNT, true); blocked = ''; location.hash = 'overview'; render(); scrollTo(0, 0); },
  welcome: () => { flag(NO_ACCOUNT, false); render(); scrollTo(0, 0); $('.google')?.focus(); },
  wipe: wipeForm, signin: signIn, signout: signOut, reload: () => location.reload(),
  install: async () => { if (!installPrompt) return installForm(); const p = installPrompt; installPrompt = null; await p.prompt(); },
  restore: () => $('#restore-file').click(),
  filter: (id) => { filter = id; render(); },
  undo: () => { const fn = undo; toast('Undone'); if (fn) { fn(); save(); } },
  unsell: (id) => { const x = state.sales.find((s) => s.id === id); ask('Remove this sale?', `The ${count(x.qty)} sold will go back into stock.`, 'Remove sale', () => { L.undoSale(state, id); save(); }); },
  delete: (id) => ask(`Delete ${itemById(id).name}?`, 'It disappears from your items. Money from its past sales stays in your totals.', 'Delete item', () => { L.removeItem(state, id); save(); }),
  delcat: (id) => { const n = L.liveItems(state).filter((i) => i.categoryId === id).length;
    ask(`Delete ${catName(id)}?`, n ? `Its ${n} ${n === 1 ? 'item' : 'items'} will be kept and moved to "No category", along with their past sales.` : 'Any past sales in it will show under "No category".', 'Delete category', () => { L.removeCategory(state, id); save(); categoriesForm(); }); },
  clear: () => ask('Clear the examples?', 'The made-up items and their sales go away. Anything you added yourself stays.', 'Clear examples', () => { L.removeExamples(state); filter = 'all'; search = ''; location.hash = 'items'; save(); }),
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && (mode !== 'loading' || b.dataset.act === 'reload')) acts[b.dataset.act](b.dataset.id); });
document.addEventListener('change', (e) => { if (e.target.id === 'period') { days = +e.target.value; render(); $('#period').focus(); } });
document.addEventListener('input', (e) => { if (e.target.id === 'search') { search = e.target.value; $('#rows').innerHTML = itemRows(); } });
window.addEventListener('hashchange', () => { render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); });
// Two tabs open: pick up what the other one saved, so neither overwrites the other.
window.addEventListener('storage', (e) => { if (mode === 'guest' && e.key === KEY && e.newValue) { if (dlg.open) close(); state = load(); render(); } });

state = load();
startOnline();
render();
showInstall();
}
