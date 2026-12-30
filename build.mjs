// Bundles src/ and Three.js into one self-contained otabai.html you can double-click.
import { context, build } from 'esbuild';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const inline = { name: 'inline', setup(b) { b.onEnd((r) => {
  if (r.errors.length) return;
  const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  writeFileSync('otabai.html', readFileSync('src/index.html', 'utf8').replace('/*BUNDLE*/', () => js));
  console.log(`otabai.html  ${(js.length / 1024).toFixed(0)} kB`);
}); } };
// A page opened by double-click may not fetch() a neighbouring file, but it may load a script. So every model is also kept as one.
for (const [name, slot] of [['h2', 'OTABAI_GLB'], ['arms', 'OTABAI_ARMS'], ['mobile_phone', 'OTABAI_PHONE'], ['cars', 'OTABAI_CARS'], ['pines', 'OTABAI_PINES'], ['interstate', 'OTABAI_GROUND']]) if (existsSync(`models/${name}.glb`)) writeFileSync(`models/${name}.glb.js`, `window.${slot}="${readFileSync(`models/${name}.glb`).toString('base64')}"`);
const opts = { entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'none', loader: { '.jpg': 'dataurl' }, plugins: [inline] };
if (process.argv.includes('--watch')) (await context(opts)).watch(); else await build(opts);
