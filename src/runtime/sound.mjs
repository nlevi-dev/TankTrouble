import {Reader} from './swf.mjs';

export const SOUND_FILES=['24_soundBullet.mp3','26_explosion5.mp3','6_pingpong.mp3','31_soundLaser.mp3','30_soundFragBomb.mp3','23_soundFragment.mp3','13_soundGatlingMotorStart.mp3','8_soundHomingFire.mp3','16_soundDeathRayCharge.mp3','9_soundMineLand.mp3','2_soundMineArm.mp3','22_soundMineDetonateCharge.mp3','18_soundHoming.mp3','15_soundDeathRayFire.mp3','11_soundGatlingShot.mp3','17_crateSpawn.mp3','21_click.mp3','27_soundCrateLand.wav','20_explosion3.mp3','10_load.wav','3_soundMineActivate.mp3','7_soundHoming2.wav','25_soundRemoteSignal.mp3','4_soundPoof.wav','14_soundGatlingMotor.mp3','12_soundGatlingMotorStop.mp3','29_soundFragmentHit.wav','28_soundFragmentHit2.wav'];

// Flash's five-bit mono ADPCM uses the IMA step table with a four-bit magnitude.
const steps = [
  7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,
  88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,
  544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,
  2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,
  9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767
];
const jump = [-1,-1,-1,-1,-1,-1,-1,-1,1,2,4,6,8,10,13,16];

function pcm(r, rate, count) {
  if (r.bits(2) !== 3) throw Error('Unsupported sound encoding');
  // Each Classic clip fits one block. The original exporter begins output
  // with the first delta after the predictor and discards any trailing bits.
  let sample = r.signed(16), index = r.bits(6);
  count = Math.min(count, Math.floor((r.bytes.length - r.pos)*8/5));
  const bytes = new Uint8Array(44 + count*2), view = new DataView(bytes.buffer);
  const ascii = new TextEncoder();
  bytes.set(ascii.encode('RIFF'));
  bytes.set(ascii.encode('WAVEfmt '), 8);
  bytes.set(ascii.encode('data'), 36);
  const u32 = (offset, value) => view.setUint32(offset, value, true);
  u32(4, bytes.length-8);
  u32(16, 16);
  u32(20, 0x10001); // PCM, mono
  u32(24, rate);
  u32(28, rate*2);
  u32(32, 0x100002); // two bytes per sample, 16 bits
  u32(40, count*2);
  for (let i = 0; i < count; i++) {
    const negative = r.bits(1), magnitude = r.bits(4), step = steps[index];
    let delta = step >> 4;
    for (let bit = 0; bit < 4; bit++) if (magnitude & (8 >> bit)) delta += step >> bit;
    sample = Math.max(-32768, Math.min(32767, sample + (negative ? -delta : delta)));
    index = Math.max(0, Math.min(88, index + jump[magnitude]));
    view.setInt16(44 + i*2, sample, true);
  }
  return bytes;
}

export function sound(symbol) {
  const r = new Reader(symbol.data), flags = r.u8();
  const sampleRate = [5512,11025,22050,44100][flags >> 2 & 3], sampleCount = r.u32();
  if (flags >> 4 === 2) {
    const seekSamples = r.i16();
    return {type:'audio/mpeg', bytes: r.bytes.subarray(r.pos), timing: {sampleRate, sampleCount, seekSamples}};
  }
  if (flags >> 4 !== 1 || flags & 1) throw Error('Unexpected Flash sound');
  return {type:'audio/wav', bytes: pcm(r, sampleRate, sampleCount)};
}
