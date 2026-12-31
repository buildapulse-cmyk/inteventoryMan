/* Stamps sw.js with a fingerprint of the site's files. Run before every release: node release.js */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const at = (f) => path.join(__dirname, f);
function fingerprint() {
  const sw = fs.readFileSync(at('sw.js'), 'utf8').replace(/\r/g, ''), hash = crypto.createHash('sha256');
  const files = [...sw.match(/const FILES = \[(.*?)\]/s)[1].matchAll(/'([^']+)'/g)].map((m) => (m[1] === './' ? 'index.html' : m[1]));
  for (const f of files) { const b = fs.readFileSync(at(f)); hash.update(f).update(f.endsWith('.png') ? b : b.toString('utf8').replace(/\r/g, '')); }
  return { sw, now: sw.match(/const VERSION = '([^']*)'/)[1], next: hash.update(sw.replace(/const VERSION = '[^']*'/, '')).digest('hex').slice(0, 10) };
}
module.exports = fingerprint;
if (require.main === module) { const { sw, next } = fingerprint(); fs.writeFileSync(at('sw.js'), sw.replace(/const VERSION = '[^']*'/, `const VERSION = '${next}'`)); console.log('version', next); }
