import {build, transform} from 'esbuild';
import {readFile, writeFile, mkdir, rm, access} from 'node:fs/promises';
import {resolve, extname, dirname, delimiter, isAbsolute} from 'node:path';
import {constants} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {gzipSync, gunzipSync} from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'dist');
const cache = resolve(root, 'build');
const testing = process.argv.includes('--test');
await mkdir(cache, {recursive: true});

let linker;
const candidates = process.env.WASM_LD ? [process.env.WASM_LD] :
  ['wasm-ld', 'wasm-ld-18', resolve(root, '.local/tools/llvm/usr/lib/llvm-18/bin/wasm-ld')];
for (const candidate of candidates) {
  const paths = isAbsolute(candidate) ? [candidate] :
    (process.env.PATH || '').split(delimiter).map(directory => resolve(directory, candidate));
  for (const path of paths) {
    try { await access(path, constants.X_OK); } catch { continue; }
    const result = spawnSync(path, ['--version'], {encoding: 'utf8'});
    if (result.status === 0) { linker = path; break; }
  }
  if (linker) break;
}
if (!linker) throw Error('Install clang and lld, or set CLANG and WASM_LD to their executable paths.');
const flags = ['--target=wasm32', '-std=c11', '-Oz', '-Wall', '-Wextra', '-Werror',
  '-fno-builtin', '-nostdlib', `-fuse-ld=${linker}`, '-Wl,--no-entry',
  '-Wl,--export-dynamic', '-Wl,--export-memory', '-Wl,--strip-all',
  '-Wl,-z,stack-size=1048576', '-Wl,--initial-memory=4194304', '-Wl,--max-memory=4194304'];
for (const [name, extra] of testing ? [['game.wasm', []], ['game-test.wasm', ['-DTESTING']]] : [['game.wasm', []]]) {
  const result = spawnSync(process.env.CLANG || 'clang', [...flags, ...extra, 'src/engine/game.c', '-o', 'build/' + name], {cwd: root, stdio: 'inherit'});
  if (result.status !== 0) throw Error('WebAssembly compilation failed');
}
if (testing) process.exit(0);

const types = {'.wasm':'application/wasm', '.js':'text/javascript'};
const files = new Map();
const report = {};
const wasm = await readFile(resolve(cache, 'game.wasm'));
const exports = WebAssembly.Module.exports(await WebAssembly.compile(wasm)).map(item => item.name);
if (!exports.includes('tick') || exports.some(name => name.startsWith('test_'))) throw Error('Unexpected release exports');
files.set('game.wasm', wasm);
report.wasm = {bytes: wasm.length, gzip: gzipSync(wasm, {level: 9}).length};

const options = {entryPoints: [resolve(root, 'src/web/site.js')], bundle: true,
  format: 'iife', target: 'es2022', write: false, legalComments: 'none', charset: 'utf8'};
const plain = (await build({...options, minify: false})).outputFiles[0].contents;
const script = (await build({...options, minify: true})).outputFiles[0].contents;
files.set('app.js', Buffer.from(script));
report.javascript = {before: plain.length, after: script.length,
  gzipBefore: gzipSync(plain, {level: 9}).length, gzipAfter: gzipSync(script, {level: 9}).length};

let html = await readFile(resolve(root, 'src/web/index.html'), 'utf8');
let css = '';
for (const match of html.matchAll(/<link[^>]*href="([^"]+\.css)"[^>]*>/g))
  css += await readFile(resolve(root, 'src/web', match[1]), 'utf8');
const style = (await transform(css, {loader: 'css', minify: true})).code;
const notices = await Promise.all(['opentype.js/LICENSE', 'tiny-inflate/LICENSE', 'string.prototype.codepointat/LICENSE-MIT.txt']
  .map(path => readFile(resolve(root, 'node_modules', path), 'utf8')));
html = html.replace('</head>', '<style>' + style + '</style></head>')
  .replace('<html lang="en">', '<html lang="en"><!--\n' + notices.join('\n') + '-->');

// A small index followed by the exact file bytes; only engine code goes into the distribution.
const index = {}, chunks = [];
let offset = 0;
for (const [name, bytes] of [...files].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
  index[name] = [offset, bytes.length, types[extname(name)] || 'application/octet-stream'];
  chunks.push(bytes);
  offset += bytes.length;
}
const header = Buffer.from(JSON.stringify(index)), length = Buffer.alloc(4);
length.writeUInt32LE(header.length);
const packed = Buffer.concat([length, header, ...chunks]);
const compressed = gzipSync(packed, {level: 9});
if (!gunzipSync(compressed).equals(packed)) throw Error('Asset compression roundtrip failed');
const bootstrap = (await transform(await readFile(resolve(root, 'src/web/boot.js'), 'utf8'),
  {loader: 'js', minify: true, target: 'es2022'})).code;
html = html.replace(/<link[^>]*href="[^"]+\.css"[^>]*>/g, '')
  .replace(/<script[^>]*src="[^"]+"[^>]*><\/script>/g, '')
  .replace(/<img([^>]*?) src="([^"]+)"/g, '<img$1 data-src="$2"')
  .replace(/>\s+</g, '><').trim()
  .replace('</body>', '<script id="game-data" type="application/octet-stream">' + compressed.toString('base64') +
    '</script><script>' + bootstrap.replaceAll('</script', '<\\/script') + '</script></body>');

await rm(output, {recursive: true, force: true});
await mkdir(output, {recursive: true});
await writeFile(resolve(output, 'index.html'), html + '\n');
report.distribution = {files: 1, html: Buffer.byteLength(html + '\n'), htmlGzip: gzipSync(html + '\n', {level: 9}).length,
  packed: packed.length, compressed: compressed.length, embeddedFiles: files.size};
await writeFile(resolve(cache, 'sizes.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
