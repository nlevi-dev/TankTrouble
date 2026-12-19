import {Font, Glyph, Path} from 'opentype.js';
import {Reader} from './swf.mjs';
import {color, contours, matrix, pathData, readEdges} from './shapes.mjs';

// DefineFont3 uses 20 subunits per font unit. Keep outlines for the static
// Flash text records and build a browser font for dynamic scores and labels.
export function readFont(symbol) {
  const r = new Reader(symbol.data);
  const flags = r.u8();
  r.u8();
  r.take(r.u8());
  const count = r.u16(), start = r.pos;
  const offsets = Array.from({length: count + 1}, () => flags & 8 ? r.u32() : r.u16());
  r.pos = start + offsets[count];
  const codes = Array.from({length: count}, () => flags & 4 ? r.u16() : r.u8());
  r.take(6);
  const glyphs = codes.map((unicode, i) => {
    const advanceWidth = Math.round(r.i16()/20);
    const bytes = r.bytes.subarray(start + offsets[i], start + offsets[i+1]);
    const [{edges}] = readEdges(new Reader(bytes));
    const path = new Path();
    for (const curve of contours(edges)) {
      const [x,y] = curve[0].start;
      path.moveTo(x/20,-y/20);
      for (const {control,end:[x,y]} of curve) {
        if (control) path.quadraticCurveTo(control[0]/20,-control[1]/20,x/20,-y/20);
        else path.lineTo(x/20,-y/20);
      }
      path.close();
    }
    const glyph = new Glyph({name: 'uni' + unicode.toString(16).padStart(4,'0'), unicode, advanceWidth, path});
    return {glyph, d: pathData(edges)};
  });
  const missing = new Glyph({name: '.notdef', advanceWidth: 512, path: new Path()});
  const font = new Font({familyName:'Eurostile', styleName:'Bold', unitsPerEm:1024,
    ascender:894, descender:-256, glyphs:[missing, ...glyphs.map(g => g.glyph)]});
  return {bytes: new Uint8Array(font.toArrayBuffer()), glyphs};
}

export function textShape(symbol, font) {
  const r = new Reader(symbol.data);
  r.rect();
  const transform = matrix(r.matrix()), glyphBits = r.u8(), advanceBits = r.u8();
  let x = 0, y = 0, size, fill, paths = '';
  for (let flags = r.u8(); flags; flags = r.u8()) {
    if (flags & 8 && r.u16() !== 1) throw Error('Unexpected text font');
    if (flags & 4) fill = color(r, false);
    if (flags & 1) x = r.i16();
    if (flags & 2) y = r.i16();
    if (flags & 8) size = r.u16()/20/1024;
    for (let count = r.u8(); count; count--) {
      const glyph = font.glyphs[r.bits(glyphBits)];
      paths += `<path fill="${fill}" fill-rule="evenodd" transform="translate(${x/20} ${y/20}) scale(${size})" d="${glyph.d}"/>`;
      x += r.signed(advanceBits);
    }
    r.align();
  }
  return `<g transform="${transform}">${paths}</g>`;
}
