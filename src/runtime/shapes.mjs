import {Reader} from './swf.mjs';

export const matrix = values => 'matrix(' + values.join(',') + ')';

export function color(r, alpha) {
  const rgb = '#' + Array.from(r.take(3), n => n.toString(16).padStart(2, '0')).join('');
  return alpha ? rgb + r.u8().toString(16).padStart(2, '0') : rgb;
}

function styles(r, tag) {
  const count = () => {
    const size = r.u8();
    return size === 255 && tag !== 2 ? r.u16() : size;
  };
  function fill() {
    const type = r.u8();
    if (type === 0) return color(r, tag >= 32);
    if (type !== 16 && type !== 18) throw Error('Unsupported Flash fill ' + type);
    const transform = r.matrix();
    const stops = Array.from({length: r.u8() & 15}, () => [r.u8()/255, color(r, tag >= 32)]);
    return {type, transform, stops};
  }
  const fills = Array.from({length: count()}, fill);
  const lines = Array.from({length: count()}, () => {
    const width = r.u16()/20 || 1;
    const flags = tag === 83 ? (r.u8() << 8) | r.u8() : 0;
    if ((flags >> 12 & 3) === 2) r.u16();
    return {width, cap: ['round','butt','square'][flags >> 14],
      paint: flags & 0x800 ? fill() : color(r, tag >= 32)};
  });
  return {fills, lines};
}

// Flash stores edges with a fill on either side. Reverse the edges on one
// side, then join by integer coordinates before converting twips to pixels.
export function readEdges(r, tag) {
  let x = 0, y = 0, left = 0, right = 0, line = 0;
  let fillBits, lineBits, fills, lines;
  const layers = [];
  function layer() {
    const style = tag ? styles(r, tag) : {fills: [null], lines: []};
    fills = style.fills.map(paint => ({paint, edges: []}));
    lines = style.lines.map(style => ({...style, edges: []}));
    layers.push(...fills, ...lines);
    fillBits = r.bits(4);
    lineBits = r.bits(4);
  }
  layer();
  for (;;) {
    if (!r.bits(1)) {
      const flags = r.bits(5);
      if (!flags) break;
      if (flags & 1) {
        const n = r.bits(5);
        x = r.signed(n);
        y = r.signed(n);
      }
      if (flags & 2) left = r.bits(fillBits);
      if (flags & 4) right = r.bits(fillBits);
      if (flags & 8) line = r.bits(lineBits);
      if (flags & 16) { r.align(); layer(); }
      continue;
    }
    const start = [x, y], straight = r.bits(1), n = r.bits(4) + 2;
    let control;
    if (straight) {
      const general = r.bits(1), vertical = !general && r.bits(1);
      if (!vertical) x += r.signed(n);
      if (general || vertical) y += r.signed(n);
    } else {
      control = [x += r.signed(n), y += r.signed(n)];
      x += r.signed(n);
      y += r.signed(n);
    }
    const end = [x, y];
    if (left) fills[left - 1].edges.push({start: end, control, end: start});
    if (right) fills[right - 1].edges.push({start, control, end});
    if (line) lines[line - 1].edges.push({start, control, end});
  }
  return layers;
}

export function* contours(edges) {
  const byStart = new Map();
  for (const edge of edges) {
    const key = String(edge.start);
    if (!byStart.has(key)) byStart.set(key, []);
    byStart.get(key).push(edge);
  }
  while (byStart.size) {
    const first = byStart.keys().next().value, path = [];
    let key = first;
    do {
      const choices = byStart.get(key), edge = choices.pop();
      if (!choices.length) byStart.delete(key);
      path.push(edge);
      key = String(edge.end);
    } while (key !== first && byStart.has(key));
    yield path;
  }
}

export function pathData(edges, divisor = 20) {
  const point = ([x,y]) => x/divisor + ' ' + y/divisor;
  let d = '';
  for (const path of contours(edges)) {
    d += 'M' + point(path[0].start);
    for (const {control,end} of path) d += (control ? 'Q' + point(control) + ' ' : 'L') + point(end);
    if (String(path.at(-1).end) === String(path[0].start)) d += 'Z';
  }
  return d;
}

function gradient({type,transform,stops}, id) {
  const tag = type === 16 ? 'linearGradient' : 'radialGradient';
  const bounds = type === 16 ? 'x1="-819.2" y1="0" x2="819.2" y2="0"' : 'cx="0" cy="0" r="819.2"';
  const colors = stops.map(([offset,paint]) => `<stop offset="${offset}" stop-color="${paint}"/>`).join('');
  return `<${tag} id="${id}" gradientUnits="userSpaceOnUse" gradientTransform="${matrix(transform)}" ${bounds}>${colors}</${tag}>`;
}

export function shape({tag,data}, defs, tint) {
  const r = new Reader(data);
  r.rect();
  if (tag === 83) { r.rect(); r.u8(); }
  return readEdges(r, tag).map(({edges, paint, width, cap}) => {
    if (!edges.length) return '';
    if (typeof paint !== 'string') {
      const id = 'gradient' + defs.length;
      defs.push(gradient(paint, id));
      paint = `url(#${id})`;
    } else if (paint.endsWith('ff') && paint.length === 9) paint = paint.slice(0,7);
    if (tint && !width) paint = tint;
    const style = width
      ? `fill="none" stroke="${paint}" data-stroke-width="${width}" stroke-width="${Math.max(1,width)}" stroke-linecap="${cap}" stroke-linejoin="round"`
      : `fill="${paint}" fill-rule="evenodd"`;
    return `<path d="${pathData(edges)}" ${style}/>`;
  }).join('');
}
