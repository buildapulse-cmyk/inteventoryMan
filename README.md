# Inventory Man

Keep track of stock, work out selling prices and profit, and see which items are flying off the shelf.

## Open it

Double-click `index.html`. It opens in your browser. There is nothing to install.

## Where the data lives

On the web address, sign in with Google and the inventory is kept online in Firebase, the same on every device.
Each account can reach only its own data (`firestore.rules`).

Without signing in, or when `index.html` is opened as a file, it stays in the browser you use, on that computer. Use the same browser each time, and use
**Backup and settings** at the bottom of the page to download a backup or move to another computer.
Clearing the browser's site data erases it. **Clear all data** in the same place deletes everything on purpose.

## Phone, tablet and app

The pages fit phones, tablets and computers. When the site is served from a web address (https), browsers
offer to install it: use **Save as an app** at the bottom of the page. It then opens from its own icon and works
without internet. This does not work when `index.html` is opened as a file.

The backup is an Excel file with
your items, sales and categories; you can edit it in Excel and restore it.

## For developers

Plain HTML, CSS and JavaScript. `logic.js` holds the calculations, `app.js` the pages, `welcome.js` the page before signing in,
`xlsx.js` reads and writes Excel files, `cloud.js` sign-in and the online copy, `sw.js` offline use.
Run the tests with `node --test`. Before each release run `node release.js`, which gives the
offline copy a new version so devices pick up the change.
