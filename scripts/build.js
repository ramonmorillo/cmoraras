// Comprobaciones de publicación y copia a dist/ (opcional: GitHub Pages puede servir la raíz del repositorio).
import fs from 'node:fs';
const required = ['index.html', 'src/app.js', 'src/clinical.js', 'src/model/raras-model.js', 'src/extractor.js', 'src/extractor-adapter.js', 'src/storage.js', 'src/workflow.js', 'src/report.js', 'src/pdf.js', 'src/assessment.js', 'src/styles.css',
  'src/cmo-ds/cmo-report.js', 'src/cmo-ds/cmo-pdf.js', 'src/cmo-ds/cmo-flow.js', 'src/cmo-ds/cmo-flow.css', 'src/cmo-ds/cmo-extractor-panel.js', 'src/cmo-ds/cmo-extractor-panel.css', 'src/cmo-ds/cmo-tokens.css', 'src/cmo-ds/cmo-components.css', 'src/cmo-ds/cmo-author-signature.js', 'src/cmo-ds/CMO-DS-VERSION.json'];
for (const f of required) if (!fs.existsSync(f)) throw new Error(`Falta ${f}`);
const jsFiles = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => e.isDirectory() ? jsFiles(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []);
for (const f of jsFiles('src')) {
  const code = fs.readFileSync(f, 'utf8');
  // Sin llamadas de red ni marcadores de proveedores de IA.
  if (/fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket\s*\(|EventSource|openai|anthropic|gemini|api[_-]?key/i.test(code)) throw new Error(`Marcador de red/IA en ${f}`);
  if (/localStorage\.clear\s*\(|sessionStorage\.clear\s*\(/.test(code)) throw new Error(`Borrado global de almacenamiento en ${f}`);
  if (!f.startsWith('src/cmo-ds/') && /console\.(log|info|debug|warn|error)\s*\(/.test(code)) throw new Error(`Salida a consola en ${f} (posible fuga de datos clínicos)`);
}
// Sin residuos del modelo respiratorio en el código publicado.
for (const f of [...jsFiles('src').filter(f => !f.startsWith('src/cmo-ds/')), 'index.html', 'src/styles.css']) {
  if (/respirator|neumolog|inhalador|nebuliz|cmorespiratorio/i.test(fs.readFileSync(f, 'utf8'))) throw new Error(`Residuo del modelo respiratorio en ${f}`);
}
fs.rmSync('dist', {recursive: true, force: true}); fs.mkdirSync('dist/src', {recursive: true});
fs.copyFileSync('index.html', 'dist/index.html'); fs.cpSync('src', 'dist/src', {recursive: true});
console.log('Build OK para /cmoraras/');
