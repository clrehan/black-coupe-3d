// Bundles everything into one index.html that opens with a double click, no server needed.
import { build } from 'esbuild';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const at = p => new URL('../' + p, import.meta.url), text = p => readFileSync(at(p), 'utf8');
const uri = (p, type) => existsSync(at(p)) ? `data:${type};base64,` + readFileSync(at(p)).toString('base64') : 'data:,';

const js = await build({ entryPoints: [at('src/main.js').pathname.replace(/^\/(\w:)/, '$1').replaceAll('%20', ' ')], bundle: true, minify: true, write: false, format: 'esm', target: 'es2022', loader: { '.bin': 'binary' } });
const css = text('src/style.css').replace('/*FONT*/', uri('node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2', 'font/woff2'));

const html = text('src/page.html')
  .replace('/*CSS*/', () => css)
  .replace('/*POSTER*/', () => uri('src/poster.webp', 'image/webp'))
  .replace('/*OUTLINE*/', () => text('src/outline.html'))
  .replace('/*JS*/', () => js.outputFiles[0].text.replaceAll('</script', '<\\/script'));
writeFileSync(at('index.html'), html);
console.log('index.html', (html.length / 1048576).toFixed(1), 'MB');
