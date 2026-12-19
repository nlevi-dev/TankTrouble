export const required = [
  ['includes/TankTrouble_v4.03.swf', 347219, '338f18682243c2dce9856251671625d0c83707195244fae3d03b64749325f43c'],
  ['Assets/GameTank.swf', 10351, '2a0d9276c96202fad8db597e802ce183d09b61aeadccded98f6c10e9bac89e13'],
  ['Assets/Tank.swf', 188223, 'cc116db1c16f14e5eb0bd2501fddf6d8e9d2324e38f7387dcbe1baebd3d84c1f'],
  ['Assets/Crate.swf', 2357, '19c320ea8e28095699c5b32bf70cf8a2f5d343f8e892f2fe909f7d049b035f36'],
  ['Assets/Laika.swf', 18335, 'c5bafd71685fca0d5b133827529ee307e7db39db7fd5361c306905bb8609b65e']
].map(([path, size, hash]) => ({
  url: 'https://classic.tanktrouble.com/' + path, name: path.split('/').pop(), size, hash
}));

export async function matches(file, bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== file.size) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, n => n.toString(16).padStart(2, '0')).join('') === file.hash;
}

function openStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('TankTrouble-Classic', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('movies');
    request.onerror = request.onblocked = () => reject(Error('Storage unavailable'));
    request.onsuccess = () => resolve(request.result);
  });
}

function storage(db, file, bytes) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('movies', bytes ? 'readwrite' : 'readonly');
    const store = tx.objectStore('movies');
    const request = bytes ? store.put(bytes, file.name) : store.get(file.name);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

export async function collectMovies() {
  if (!globalThis.crypto?.subtle) throw Error('File verification requires HTTPS or localhost.');
  const panel = document.querySelector('#setup'), loading = document.querySelector('#loading');
  const picker = panel.querySelector('input'), link = panel.querySelector('a');
  const message = panel.querySelector('[role="alert"]');
  const movies = new Map();
  let db;
  function sessionOnly() {
    panel.querySelector('.storage').textContent = 'Browser storage is unavailable. Files will only last for this visit.';
  }
  try {
    db = await openStorage();
    for (const file of required) {
      const bytes = await storage(db, file);
      if (await matches(file, bytes)) movies.set(file.name, bytes);
    }
  } catch { sessionOnly(); }

  const missing = required.filter(file => !movies.has(file.name));
  for (const file of missing) {
    panel.querySelector('h2').textContent = file.name;
    panel.querySelector('.progress').textContent = `Game setup · ${movies.size} of ${required.length} files verified`;
    panel.querySelector('progress').value = movies.size;
    link.href = file.url;
    link.download = file.name;
    link.textContent = 'Download ' + file.name;
    message.textContent = '';
    loading.hidden = true;
    panel.hidden = false;
    panel.querySelector('h2').focus({preventScroll: true});
    await new Promise(resolve => {
      async function select(selected) {
        if (!selected || picker.disabled) return;
        picker.disabled = true;
        message.textContent = '';
        try {
          const bytes = selected.size === file.size && new Uint8Array(await selected.arrayBuffer());
          if (!await matches(file, bytes)) {
            message.textContent = `“${selected.name}” doesn’t match ${file.name}. Choose the original file from the link above.`;
            return;
          }
          if (db) {
            try { await storage(db, file, bytes); } catch { sessionOnly(); }
          }
          movies.set(file.name, bytes);
          resolve();
        } catch {
          message.textContent = 'Could not read the file. Try selecting it again.';
        } finally {
          picker.value = '';
          picker.disabled = false;
        }
      }
      picker.onchange = () => select(picker.files[0]);
      panel.ondragover = event => event.preventDefault();
      panel.ondrop = event => {
        event.preventDefault();
        select(event.dataTransfer.files[0]);
      };
    });
  }
  db?.close();
  panel.remove();
  loading.hidden = false;
  loading.textContent = 'Preparing game resources…';
  return required.map(file => movies.get(file.name));
}
