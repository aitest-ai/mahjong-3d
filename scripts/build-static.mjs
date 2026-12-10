// 打包成純靜態網站（dist/），給 GitHub Pages 用。連線改走點對點。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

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
// 版本號：GitHub Pages 會快取 10 分鐘，所有檔案網址都加上版本，避免新舊檔案混用
let VERSION = process.env.GITHUB_SHA ? process.env.GITHUB_SHA.slice(0, 8) : '';
if (!VERSION) { try { VERSION = execSync('git rev-parse --short=8 HEAD', { cwd: ROOT }).toString().trim(); } catch { VERSION = 'dev'; } }
VERSION += '-' + Date.now().toString(36);
const stamp = rel => rel + (rel.includes('?') ? '&' : '?') + 'v=' + VERSION;
// 改寫 js 裡的相對 import（同一個檔案每處都加同一個版本，模組不會被載入兩次）
function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f);
    if (fs.statSync(full).isDirectory()) { if (f !== 'vendor') walk(full); continue; }
    if (!f.endsWith('.js')) continue;
    const src = fs.readFileSync(full, 'utf8').replace(/(\bfrom\s*['"])(\.{1,2}\/[^'"?]+\.js)(['"])/g, (m, a, b, c) => a + stamp(b) + c);
    fs.writeFileSync(full, src);
  }
}
walk(path.join(OUT, 'js'));
walk(path.join(OUT, 'shared'));
// 標記為靜態站（前端不打 /health），並寫入版本
const html = path.join(OUT, 'index.html');
fs.writeFileSync(html, fs.readFileSync(html, 'utf8')
  .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta name="mj-static" content="1">\n<meta name="mj-version" content="${VERSION}">`)
  .replace('href="style.css"', `href="${stamp('style.css')}"`)
  .replace('src="js/main.js"', `src="${stamp('js/main.js')}"`));
fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify({ v: VERSION }));
console.log('dist/ 完成，版本', VERSION);
