// 打包成純靜態網站（dist/），給 GitHub Pages 用。連線改走點對點。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist');
const cp = (from, to) => fs.cpSync(path.join(ROOT, from), path.join(OUT, to), { recursive: true });

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
cp('public', '.');
cp('shared', 'shared');
cp('docs', 'docs');
for (const f of [
  'build/three.module.js', 'build/three.core.js',
  'examples/jsm/controls/OrbitControls.js', 'examples/jsm/geometries/RoundedBoxGeometry.js',
]) cp(`node_modules/three/${f}`, `vendor/three/${f}`);
fs.copyFileSync(path.join(ROOT, 'node_modules/three/LICENSE'), path.join(OUT, 'vendor/three/LICENSE'));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
// 標記為靜態站：前端就不會去打 /health 探測伺服器（避免 404）
const html = path.join(OUT, 'index.html');
fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="mj-static" content="1">'));
console.log('dist/ 完成');
