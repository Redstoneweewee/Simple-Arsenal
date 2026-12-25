// Draws the guns that are in packs/ now while aiming, large, for comparing: node tools/remodel_guns/original_views.mjs <folder> <gun...>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../guns/load.mjs';
import { bigger } from './aiming_preview.mjs';
const [out, ...guns] = process.argv.slice(2), dir = path.join(ROOT, 'tools/anchor_animations'), tmp = path.join(dir, 'preview_big_tmp.mjs');
fs.writeFileSync(tmp, bigger(fs.readFileSync(path.join(dir, 'preview.mjs'), 'utf8'), [960, 540], 1));
try { for (const g of guns) console.log(execFileSync(process.execPath, [tmp, path.join(out, g + '.png'), `${g}:aim:0`], { cwd: ROOT, encoding: 'utf8' })); } finally { fs.rmSync(tmp); }
