/* Google sign-in, and the online copy of the inventory in Firebase Firestore.
   The settings below are meant to be public. What keeps the data private is firestore.rules,
   which lets each signed-in person reach only their own shop, users/{their id}.

   <shop>              currency and categories
   <shop>/items/{id}   one record for each item
   <shop>/days/{date}  all sales of one day together, which keeps a year of sales within the free daily reads */
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
const config = {
  apiKey: 'AIzaSyCp9O6QuYxI899gxuxCds8wkcZC9cr5HqM',
  authDomain: 'inventoryman-102e4.firebaseapp.com',
  projectId: 'inventoryman-102e4',
  storageBucket: 'inventoryman-102e4.firebasestorage.app',
  messagingSenderId: '998578448484',
  appId: '1:998578448484:web:11560dc35317885f581771',
};
let appReady, authReady, ready;
const startApp = () => (appReady ||= import(SDK + 'firebase-app.js').then((m) => m.initializeApp(config)));
const startAuth = () => (authReady ||= Promise.all([startApp(), import(SDK + 'firebase-auth.js')]).then(([app, fa]) => ({ fa, auth: fa.getAuth(app) })));

/* Calls back with { uid, email } or null, now and whenever it changes. */
export async function watchUser(onUser) {
  const { fa, auth } = await startAuth();
  auth.useDeviceLanguage();
  current = { fa, auth };
  fa.onAuthStateChanged(auth, (u) => onUser(u && { uid: u.uid, email: u.email || '' }));
}
let current;
/* Not async before the pop-up opens: browsers only allow a pop-up straight after a tap. */
export function signIn() {
  const provider = new current.fa.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return current.fa.signInWithPopup(current.auth, provider);
}
export const warmUp = () => { connect().catch(() => {}); };
/* Also takes the inventory off this device. It stays in the account. */
export async function signOut() {
  if (ready) {
    const { fs, db } = await ready;
    await fs.terminate(db);
    await fs.clearIndexedDbPersistence(db).catch(() => {}); // refused while another tab is open
  }
  await current.fa.signOut(current.auth);
}

const connect = () => (ready ||= (async () => {
  const [app, fs] = await Promise.all([startApp(), import(SDK + 'firebase-firestore.js')]);
  // Kept on the device too, so the site works without internet and catches up later.
  const db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  return { fs, db };
})().catch((e) => { ready = null; throw e; }));

/* Opens the shop stored at a path like "users/abc".
   onShop(shop, { exists, confirmed, waiting }) runs now and after every change, here or on another device.
     exists: the shop has been set up; confirmed: checked with the server; waiting: changes not yet uploaded. */
export async function openShop(path, onShop, onError) {
  const L = window.Logic, { fs, db } = await connect();
  const root = fs.doc(db, path), items = fs.collection(root, 'items'), days = fs.collection(root, 'days');
  const got = {}; let timer, closed = false;
  const show = () => {
    if (closed || !got.root || !got.items || !got.days) return;
    const all = Object.values(got), rows = (q) => q.docs.map((d) => ({ ...d.data(), id: d.id }));
    onShop(L.assemble(got.root.data(), rows(got.items), rows(got.days)), {
      exists: got.root.exists(), confirmed: all.every((x) => !x.metadata.fromCache), waiting: all.some((x) => x.metadata.hasPendingWrites),
    });
  };
  // One sale touches two records; wait a moment so both are shown together.
  const listen = (key, ref) => fs.onSnapshot(ref, { includeMetadataChanges: true }, (s) => { got[key] = s; clearTimeout(timer); timer = setTimeout(show, 20); }, (e) => { if (!closed) onError(e); });
  const stops = [listen('root', root), listen('items', items), listen('days', days)];

  // Firestore keeps the writes in order and retries them when the internet is back.
  // Pieces of 400 records stay well inside the size limit for one write.
  async function send(writes) {
    const sent = [];
    for (let n = 0; n < writes.length; n += 400) { const b = fs.writeBatch(db); writes.slice(n, n + 400).forEach((w) => w(b)); sent.push(b.commit()); }
    await Promise.all(sent);
  }
  return {
    /* Finishes when the server has it. exact: see Logic.changes. */
    push(base, next, exact) {
      const c = L.changes(base, next, exact), gone = fs.deleteField(), merge = { merge: true }, writes = [];
      const head = { ...c.settings };
      if (c.categories.length) head.categories = Object.fromEntries(c.categories.map((x) => [x.id, x.remove ? gone : strip(x.set)]));
      if (Object.keys(head).length) writes.push((b) => b.set(root, head, merge));
      const byDay = new Map();
      for (const x of c.sales) {
        const day = L.dayKey(x.remove ? x.at : x.set.at);
        if (!byDay.has(day)) byDay.set(day, {});
        byDay.get(day)[x.id] = x.remove ? gone : strip(x.set);
      }
      for (const x of c.items) writes.push((b) => {
        const ref = fs.doc(items, x.id);
        if (x.remove) return b.delete(ref);
        const data = strip(x.set);
        x.clear.forEach((k) => { data[k] = gone; });
        if (x.addStock) data.stock = fs.increment(x.addStock);
        b.set(ref, data, merge);
      });
      for (const [day, sales] of byDay) writes.push((b) => b.set(fs.doc(days, day), { sales }, merge));
      return send(writes);
    },
    /* Deletes every item, category and sale online. */
    wipe(currency) {
      return send([...got.items.docs, ...got.days.docs].map((d) => (b) => b.delete(d.ref)).concat((b) => b.set(root, { currency, currencyChosen: true, categories: {} })));
    },
    close() { closed = true; clearTimeout(timer); stops.forEach((stop) => stop()); },
  };
}
/* The id is the record's name, so it is not stored twice. */
const strip = ({ id, ...rest }) => Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
