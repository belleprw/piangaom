/* ที่เก็บข้อมูลของเว็บแอป: IndexedDB ในเบราว์เซอร์ของผู้ใช้ ไม่มีการส่งข้อมูลออกนอกเครื่อง */
(() => {
  const subs = new Set();
  const channel = 'BroadcastChannel' in self ? new BroadcastChannel('piangaom') : null;
  const opened = new Promise((resolve, reject) => {
    const req = indexedDB.open('piangaom', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('docs');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  opened.catch(() => {});

  const merge = (a, b) => {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) {
      const deep = v && typeof v === 'object' && !Array.isArray(v);
      out[k] = deep ? merge(out[k] && typeof out[k] === 'object' ? out[k] : {}, v) : v;
    }
    return out;
  };
  const read = async (key) => {
    const store = (await opened).transaction('docs').objectStore('docs');
    return new Promise((res, rej) => {
      const r = store.get(key);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  };
  const readAll = async (prefix) => {
    const store = (await opened).transaction('docs').objectStore('docs');
    const range = IDBKeyRange.bound(prefix + '/', prefix + '/\uffff');
    return new Promise((res, rej) => {
      const out = [];
      const r = store.openCursor(range);
      r.onsuccess = () => {
        const c = r.result;
        if (!c) return res(out);
        out.push([c.key, c.value]);
        c.continue();
      };
      r.onerror = () => rej(r.error);
    });
  };
  // อ่านและเขียนในธุรกรรมเดียว เปิดหลายแท็บพร้อมกันจึงไม่ทับกัน
  const write = async (key, change) => {
    const tx = (await opened).transaction('docs', 'readwrite');
    const store = tx.objectStore('docs');
    await new Promise((res, rej) => {
      const r = store.get(key);
      r.onsuccess = () => store.put(change(r.result), key);
      tx.oncomplete = res;
      tx.onerror = tx.onabort = () =>
        rej({ code: tx.error?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'failed' });
    });
    notify();
    channel?.postMessage(1);
  };
  const notify = () => subs.forEach((f) => f());
  if (channel) channel.onmessage = notify;

  const metadata = { fromCache: false };
  const snap = (key, value) => ({ id: key.split('/').pop(), exists: value !== undefined, data: () => value, metadata });
  const listen = (load, next, error) => {
    let turn = 0;
    const run = () => {
      const mine = ++turn;
      load().then((s) => mine === turn && next(s), (e) => error?.(e));
    };
    subs.add(run);
    run();
    return () => subs.delete(run);
  };
  const db = {
    doc: (key) => ({
      get: async () => snap(key, await read(key)),
      set: (data) => write(key, () => data),
      update: (data) => write(key, (old) => merge(old || {}, data)),
      onSnapshot: (next, error) => listen(async () => snap(key, await read(key)), next, error),
    }),
    collection: (path) => ({
      onSnapshot: (next, error) =>
        listen(async () => ({ docs: (await readAll(path)).map(([k, v]) => snap(k, v)), metadata }), next, error),
    }),
  };
  const downloads = {
    async save({ filename, data }) {
      const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: filename });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    },
  };
  self.piangaomStore = {
    async use(name) {
      if (name === 'db') return opened.then(() => db, () => null);
      if (name === 'user') return { id: async () => 'me' };
      if (name === 'downloads') return downloads;
      return null;
    },
  };
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost')
    navigator.serviceWorker?.register('sw.js').catch(() => {});
})();
