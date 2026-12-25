// Copies what a trial made into packs/, only after the user has approved the pictures.
//   node tools/remodel_guns/install.mjs guns <gun> [...]   the files in out/install/ that belong to these guns (made by trial.mjs)
//   node tools/remodel_guns/install.mjs ammo | magazines   the files in out/ammo/files or out/magazines/files
// The files that are replaced are kept in out/replaced/. Stops if a file in packs/ is newer than the trial.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../guns/load.mjs';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out'), [what, ...guns] = process.argv.slice(2), from = what === 'guns' ? path.join(OUT, 'install') : path.join(OUT, what, 'files');
const files = []; const walk = d => { for (const e of fs.readdirSync(path.join(from, d), { withFileTypes: true })) { const f = d ? d + '/' + e.name : e.name; e.isDirectory() ? walk(f) : files.push(f); } }; walk('');
const other = what === 'guns' ? files.filter(f => !guns.some(g => new RegExp(`(^|[/._])${g}(_ground|_texture)?[./]`).test(f))) : [];
if (other.length) { console.error('The trial also changed files that do not belong to these guns; look at them first:\n  ' + other.join('\n  ')); if (!guns.includes('--all')) process.exit(1); }
const newer = files.filter(f => fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).mtimeMs > fs.statSync(path.join(from, f)).mtimeMs);
if (newer.length) { console.error('Changed since the trial, run it again:\n  ' + newer.join('\n  ')); process.exit(1); }
for (const f of files) {
	const to = path.join(ROOT, f), keep = path.join(OUT, 'replaced', f);
	if (fs.existsSync(to) && !fs.existsSync(keep)) { fs.mkdirSync(path.dirname(keep), { recursive: true }); fs.copyFileSync(to, keep); }
	fs.mkdirSync(path.dirname(to), { recursive: true }); const old = f.startsWith('packs/data/guns/') && fs.statSync(to); fs.copyFileSync(path.join(from, f), to); if (old) fs.utimesSync(to, old.atime, old.mtime); // a newer definition would have all shot sounds built again
	console.log('wrote ' + f);
}
