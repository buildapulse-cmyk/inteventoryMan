'use strict';
/* The welcome page, shown to anyone who is not signed in. */
{
  // One product on the shelf: x and floor y, width, height, colour, darker side, and a label shape.
  const box = (x, y, w, h, c, d) => `<g><path d="M${x} ${y - h}h${w}v${h}h-${w}z" fill="${c}"/><path d="M${x + w * .74} ${y - h}h${w * .26}v${h}h-${w * .26}z" fill="${d}"/><rect x="${x + w * .16}" y="${y - h * .62}" width="${w * .42}" height="${h * .3}" rx="3" fill="#fff" opacity=".85"/></g>`;
  const bottle = (x, y, c, d) => `<g><path d="M${x + 11} ${y - 84}h14v16q11 6 11 20v42q0 6-6 6h-24q-6 0-6-6v-42q0-14 11-20z" fill="${c}"/><path d="M${x + 25} ${y - 68}q11 6 11 20v42q0 6-6 6h-7v-68z" fill="${d}"/><rect x="${x + 9}" y="${y - 92}" width="18" height="10" rx="3" fill="#f47230"/><rect x="${x}" y="${y - 42}" width="36" height="20" fill="#fff" opacity=".9"/></g>`;
  const tin = (x, y, c, d) => `<g><rect x="${x}" y="${y - 50}" width="44" height="50" rx="4" fill="${c}"/><path d="M${x + 32} ${y - 50}h8q4 0 4 4v42q0 4-4 4h-8z" fill="${d}"/><rect x="${x}" y="${y - 50}" width="44" height="7" rx="3" fill="#dfe8ff"/><circle cx="${x + 17}" cy="${y - 21}" r="9" fill="#fff" opacity=".9"/></g>`;
  const shelf = (y) => `<path d="M20 ${y}h400v14h-400z" fill="#fff"/><path d="M20 ${y + 14}h400v8h-400z" fill="#a9c0f5"/>`;
  const O = ['#ff9a5c', '#f47230'], Y = ['#ffd166', '#f2b233'], B = ['#9dc1ff', '#7aa5f2'], M = ['#8be0c8', '#5cc4a7'];
  const picture = `<svg class="shelves" viewBox="0 0 520 440" role="img" aria-label="A shop shelf with products flying off it">
    <path d="M20 40h400v384h-400z" fill="#163f9f"/><path d="M20 40h12v384h-12zM408 40h12v384h-12z" fill="#fff"/><path d="M416 40h4v384h-4z" fill="#a9c0f5"/>
    ${box(48, 150, 62, 74, ...Y)}${box(118, 150, 50, 56, ...M)}
    ${shelf(150)}
    ${bottle(50, 280, ...B)}${bottle(94, 280, ...B)}${tin(148, 280, ...O)}${tin(198, 280, ...O)}
    ${shelf(280)}
    ${box(48, 402, 74, 62, ...M)}${tin(134, 402, ...Y)}${box(190, 402, 58, 78, ...O)}${box(256, 402, 58, 52, ...B)}${bottle(332, 402, ...M)}
    ${shelf(402)}
    <g fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55"><path d="M262 250q40-14 62-40M274 268q34-6 58-28M196 118q34-8 58-34M206 136q36-6 62-28"/></g>
    <g class="fly"><g transform="translate(330 176) rotate(18) scale(1.15)">${bottle(0, 40, ...B)}</g></g>
    <g class="fly two"><g transform="translate(272 52) rotate(-14) scale(1.1)">${box(0, 40, 62, 66, ...O)}</g></g>
    <g class="fly three"><g transform="translate(430 74) rotate(24) scale(1.1)">${tin(0, 40, ...Y)}</g></g>
  </svg>`;
  const google = '<svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

  /* ready: the Google code has loaded. saved: text about data already in this browser, or ''. */
  window.welcomePage = ({ ready, failed, saved }) => `<section class="hero"><div>
      <h1>See what sells.<br>Know what you earn.</h1>
      <p>Inventory Man counts your stock, works out your prices and profit, and shows which items are flying off the shelf.</p>
      <button class="google" data-act="signin"${ready ? '' : ' disabled'}>${google}<span>${ready || failed ? 'Sign in with Google' : 'Getting ready…'}</span></button>
      ${failed ? '<p class="fine">Google could not be reached. Check your internet connection, then <button class="plain" data-act="reload">try again</button>.</p>' : ''}
      <p class="fine">${saved || 'Your inventory stays private to your account and shows on your phone, tablet and computer.'}</p>
      <button class="plain" data-act="tryit">${saved ? 'Continue without signing in' : 'Look around first with example items'}</button>
    </div>${picture}</section>
    <section class="points">
      <div><h2>Your own categories</h2><p>Group items your way and see how much money each group brings in.</p></div>
      <div><h2>Prices worked out for you</h2><p>Type what an item costs you and get a selling price and the profit on each one.</p></div>
      <div><h2>Never caught short</h2><p>See your best sellers and about how many days of stock you have left.</p></div>
    </section>`;
}
