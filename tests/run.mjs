/* The automatic security test. GitHub runs it after every change (.github/workflows/security.yml).
   It builds the server from setup.sql with made-up people, attacks it, and fails if one attack succeeds.
   It also fails if a secret key is ever put in any file here. */
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { harness } from './harness.mjs';

const here = import.meta.dirname, root = process.env.GITHUB_WORKSPACE || here;
const first = await harness(PGlite, await readFile(join(here, 'setup.sql'), 'utf8'), pgcrypto);
/* attack.js is written for a page, so it is given a window. A global one would make the database think that it is in a browser. */
const attack = new Function('window', await readFile(join(here, 'attack.js'), 'utf8') + '\n;return attack;')(globalThis);
const { list, failed } = await attack(first[0], first[1]);
for (const [name, good, got] of list) console.log(good ? '  blocked / ok ' : '  !!! FAILED   ', name, got);

const SECRET = [/sb_secret_[A-Za-z0-9_-]{8,}/, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/, /postgres(?:ql)?:\/\/[^\s'"]+:[^\s'"]+@/, /BEGIN [A-Z ]*PRIVATE KEY/];
let bad = 0, files = 0;
for (const f of await readdir(root, { recursive: true, withFileTypes: true })) {
  const path = join(f.parentPath, f.name);
  if (!f.isFile() || /[\\/](node_modules|\.git)[\\/]/.test(path) || /\.png$/.test(f.name)) continue;
  files++; const text = await readFile(path, 'utf8');
  for (const r of SECRET) if (r.test(text)) { bad++; console.log('  !!! SECRET KEY in', f.name); }
}
console.log(`\n${list.length - failed.length} checks passed, ${failed.length} failed. ${files} files searched for secret keys, ${bad} found.`);
process.exit(failed.length || bad ? 1 : 0);
