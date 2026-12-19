import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {matches, required} from '../src/web/setup.js';
import {movie} from '../src/runtime/swf.mjs';
import {pathData} from '../src/runtime/shapes.mjs';

test('setup identifies each supported movie by size and SHA-256, independent of filename', async () => {
  assert.equal(required.length,5);
  assert.equal(new Set(required.map(file => file.hash)).size,5);
  for (const file of required) {
    assert.equal(new URL(file.url).origin,'https://classic.tanktrouble.com');
    assert.match(file.hash,/^[a-f0-9]{64}$/);
    assert.equal(await matches(file,undefined),false);
    assert.equal(await matches(file,new Uint8Array(file.size)),false);
  }
  const file = {size:3,hash:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'};
  assert.ok(await matches(file,new TextEncoder().encode('abc')));
  assert.equal(await matches(file,new TextEncoder().encode('abc!')),false);
  assert.equal(await matches(file,new TextEncoder().encode('abd')),false);
});

test('compressed movie reader handles placement, removal and ignored action tags',async () => {
  const tag = (code,...bytes) => [(code<<6 | bytes.length)&255,code>>2,...bytes];
  const body = Buffer.from([
    0x08,0, 0,25, 2,0, // empty stage bounds, rate, count
    ...tag(26,6,1,0,42,0,0), ...tag(12,0), ...tag(1),
    ...tag(28,1,0), ...tag(1), ...tag(0)
  ]);
  const header = Buffer.from([67,87,83,8,body.length+8,0,0,0]);
  const data = Buffer.concat([header,deflateSync(body)]);
  assert.deepEqual((await movie(data)).frames(0),[[{id:42,depth:1,matrix:[1,0,0,1,0,0]}],[]]);
  data[4]++;
  await assert.rejects(movie(data),/length/);
  await assert.rejects(movie(Buffer.from('bad')),/compressed/);
});

test('Flash edges are connected before conversion to SVG coordinates', () => {
  const edges = [
    {start:[0,0],end:[20,0]},
    {start:[20,20],end:[0,0]},
    {start:[20,0],control:[30,10],end:[20,20]}
  ];
  assert.equal(pathData(edges),'M0 0L1 0Q1.5 0.5 1 1L0 0Z');
});
