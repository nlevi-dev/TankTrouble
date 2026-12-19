// Data-only reader for the tags used by the pinned Classic movies. Never run
// ActionScript or follow an import URL from a movie.
const decoder = new TextDecoder();

export class Reader {
  constructor(bytes) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.pos = this.bitsLeft = 0;
  }
  take(size) {
    const start = this.pos;
    this.pos += size;
    if (this.pos > this.bytes.length) throw Error('Truncated Flash record');
    return this.bytes.subarray(start, this.pos);
  }
  u8() { return this.view.getUint8(this.pos++); }
  u16() { this.pos += 2; return this.view.getUint16(this.pos - 2, true); }
  i16() { this.pos += 2; return this.view.getInt16(this.pos - 2, true); }
  u32() { this.pos += 4; return this.view.getUint32(this.pos - 4, true); }
  string() {
    const end = this.bytes.indexOf(0, this.pos);
    if (end < 0) throw Error('Unterminated Flash string');
    return decoder.decode(this.take(end - this.pos + 1).subarray(0, -1));
  }
  align() { this.bitsLeft = 0; }
  bits(n) {
    let value = 0;
    while (n > 0) {
      if (!this.bitsLeft) {
        this.byte = this.u8();
        this.bitsLeft = 8;
      }
      const count = Math.min(n, this.bitsLeft);
      this.bitsLeft -= count;
      value = value * (1 << count) + ((this.byte >> this.bitsLeft) & ((1 << count) - 1));
      n -= count;
    }
    return value;
  }
  signed(n) { return n ? (this.bits(n) << (32 - n)) >> (32 - n) : 0; }
  rect() {
    const n = this.bits(5);
    const bounds = Array.from({length: 4}, () => this.signed(n) / 20);
    this.align();
    return bounds;
  }
  matrix() {
    const pair = divisor => {
      const n = this.bits(5);
      return [this.signed(n) / divisor, this.signed(n) / divisor];
    };
    const [a, d] = this.bits(1) ? pair(65536) : [1, 1];
    const [b, c] = this.bits(1) ? pair(65536) : [0, 0];
    const [x, y] = pair(20);
    this.align();
    return [a, b, c, d, x, y];
  }
  *tags() {
    while (this.pos < this.bytes.length) {
      const header = this.u16(), code = header >> 6, size = header & 63;
      if (!code) return;
      yield [code, new Reader(this.take(size === 63 ? this.u32() : size))];
    }
  }
}

function timeline(reader) {
  const layers = new Map(), frames = [];
  for (const [tag, r] of reader.tags()) {
    if (tag === 1) frames.push([...layers.values()].sort((a,b) => a.depth - b.depth));
    if (tag === 28) layers.delete(r.u16());
    if (tag !== 26 && tag !== 70) continue;
    const flags = r.u8(), extra = tag === 70 ? r.u8() : 0, depth = r.u16();
    const item = flags & 1 ? {...layers.get(depth)} : {depth, matrix: [1,0,0,1,0,0]};
    if (flags & 2) item.id = r.u16();
    if (flags & 4) item.matrix = r.matrix();
    if (flags & 8) {
      const add = r.bits(1), multiply = r.bits(1), n = r.bits(4);
      if (multiply) item.opacity = Array.from({length: 4}, () => r.signed(n))[3] / 256;
      if (add) r.bits(4 * n);
      r.align();
    }
    if (flags & 16) r.u16();
    if (flags & 32) item.name = r.string();
    if (flags & 64) item.clip = r.u16();
    if ((extra & 1) && r.u8() && r.u8() === 0) {
      r.take(16); // drop shadow RGBA, blur radii and angle
      item.shadow = {distance: r.u32()/65536, strength: r.u16()/256};
    }
    layers.set(depth, item);
  }
  return frames;
}

export async function movie(bytes) {
  const header = new Reader(bytes);
  if (decoder.decode(header.take(3)) !== 'CWS') throw Error('Expected compressed Flash movie');
  header.u8();
  const stream = new Blob([bytes.subarray(8)]).stream().pipeThrough(new DecompressionStream('deflate'));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  if (data.length + 8 !== header.u32()) throw Error('Invalid Flash movie length');
  const r = new Reader(data);
  r.rect();
  r.take(4);
  const symbols = new Map(), exports = new Map(), timelines = new Map();
  const root = new Reader(data.subarray(r.pos));
  for (const [tag, body] of r.tags()) {
    if (tag === 56) {
      for (let n = body.u16(); n; n--) {
        const id = body.u16();
        exports.set(body.string(), id);
      }
    } else if ([2,11,14,22,32,39,75,83].includes(tag)) {
      const id = body.u16();
      symbols.set(id, {tag, data: body.bytes.subarray(2)});
    }
  }
  function frames(id) {
    if (!timelines.has(id)) {
      const body = id ? new Reader(symbols.get(id).data.subarray(2)) : root;
      timelines.set(id, timeline(body));
    }
    return timelines.get(id);
  }
  return {symbols, exports, frames};
}
