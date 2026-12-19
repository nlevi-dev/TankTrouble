import {collectMovies} from './setup.js';
import {extract} from '../runtime/extract.mjs';

const files = globalThis.tankAssets;
delete globalThis.tankAssets;
const urls = new Map();

export function assetURL(path) {
  path = decodeURIComponent(path);
  if (!urls.has(path)) {
    const asset = files.get(path);
    if (!asset) throw Error('Missing asset: ' + path);
    urls.set(path, URL.createObjectURL(new Blob([asset.bytes], {type: asset.type})));
  }
  return urls.get(path);
}

export async function fetchAsset(path) {
  path = decodeURIComponent(path);
  const asset = files.get(path);
  if (!asset) throw Error('Missing asset: ' + path);
  return new Response(asset.bytes, {headers: {'Content-Type': asset.type}});
}

export async function preparePage() {
  const sources = await collectMovies();
  await extract(sources, files);
  const font = new FontFace('Eurostile', files.get('assets/fonts/Eurostile.otf').bytes, {weight: '700'});
  document.fonts.add(await font.load());
  document.querySelector('#joining').style.setProperty('--joining', 'url("' + assetURL('assets/interface/joining.svg') + '")');
  for (const image of document.querySelectorAll('img[data-src]')) image.src = assetURL(image.dataset.src);
}
