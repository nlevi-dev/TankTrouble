(async () => {
  try {
    if (!globalThis.DecompressionStream) throw Error('Please use a browser with gzip support.');
    const encoded = document.querySelector('#game-data').textContent.trim();
    const binary = atob(encoded), compressed = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) compressed[i] = binary.charCodeAt(i);
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    const length = new DataView(bytes.buffer).getUint32(0, true);
    const index = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length)));
    const files = globalThis.tankAssets = new Map();
    for (const [name, [offset, size, type]] of Object.entries(index))
      files.set(name, {bytes: bytes.subarray(4 + length + offset, 4 + length + offset + size), type});
    document.querySelector('#game-data').remove();
    const script = document.createElement('script');
    script.textContent = new TextDecoder().decode(files.get('app.js').bytes);
    document.body.append(script);
  } catch (error) {
    document.querySelector('#loading').textContent = 'Unable to start: ' + error.message;
    console.error(error);
  }
})();
