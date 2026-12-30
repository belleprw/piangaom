/* ข้อมูลของเว็บแอป: บันทึกลง IndexedDB ในเครื่องทันที แล้วซิงก์กับ Supabase เมื่อมีเน็ต
   ทุกการแก้ไขเป็น patch ที่ส่งซ้ำได้โดยผลไม่เปลี่ยน จึงเข้าคิวรอตอนออฟไลน์ได้ */
(() => {
  const client = supabase.createClient(self.PIANGAOM.url, self.PIANGAOM.key, {
    auth: { flowType: 'implicit', storageKey: 'piangaom-auth' },
  });
  const subs = new Set();
  const status = { pending: 0, state: 'idle', onchange: null };
  let uid, idb, channel, pulled = false, timer;
  let ready;
  const signedIn = new Promise((r) => (ready = r));

  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const merge = (a, b) => {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = isObj(v) ? (isObj(out[k]) ? merge(out[k], v) : v) : v;
    return out;
  };
  const ask = (r) => new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const done = (tx) => new Promise((res, rej) => {
    tx.oncomplete = res;
    tx.onerror = tx.onabort = () => rej({ code: tx.error?.name === 'QuotaExceededError' ? 'quota_exceeded' : 'failed' });
  });
  const dbName = (id) => 'piangaom-' + id;
  const openDb = (id) => {
    const r = indexedDB.open(dbName(id), 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('docs');
      r.result.createObjectStore('outbox', { autoIncrement: true });
      r.result.createObjectStore('meta');
    };
    return ask(r);
  };
  const notify = (tell) => {
    subs.forEach((f) => f());
    if (tell) channel?.postMessage(1);
  };
  const setStatus = async (state) => {
    if (state) status.state = state;
    if (idb) status.pending = await ask(idb.transaction('outbox').objectStore('outbox').count());
    status.onchange?.(status);
  };

  const write = async (key, patch) => {
    const tx = idb.transaction(['docs', 'outbox'], 'readwrite');
    const docs = tx.objectStore('docs');
    const r = docs.get(key);
    r.onsuccess = () => docs.put(merge(r.result || {}, patch), key);
    tx.objectStore('outbox').add({ key, patch });
    await done(tx);
    notify(true);
    setStatus();
    sync();
  };

  const push = async () => {
    for (;;) {
      const cur = await ask(idb.transaction('outbox').objectStore('outbox').openCursor());
      if (!cur) return;
      const { key, value } = { key: cur.key, value: cur.value };
      const { error } = await client.rpc('merge_doc', { doc_key: value.key, patch: value.patch });
      if (error) throw error;
      const tx = idb.transaction('outbox', 'readwrite');
      tx.objectStore('outbox').delete(key);
      await done(tx);
    }
  };
  const pull = async () => {
    const since = await ask(idb.transaction('meta').objectStore('meta').get('since'));
    let newest = since, from = 0, changed = false;
    for (;;) {
      let q = client.from('docs').select('key,data,updated_at').order('updated_at').order('key').range(from, from + 199);
      // เผื่อเวลาย้อน 1 นาที กันรายการที่บันทึกพร้อมกันจากอีกเครื่องหลุด
      if (since) q = q.gte('updated_at', new Date(Date.parse(since) - 60000).toISOString());
      const { data, error } = await q;
      if (error) throw error;
      const tx = idb.transaction(['docs', 'outbox'], 'readwrite');
      const docs = tx.objectStore('docs');
      const waiting = tx.objectStore('outbox').getAll();
      waiting.onsuccess = () => {
        for (const row of data) {
          let value = row.data;
          for (const w of waiting.result) if (w.key === row.key) value = merge(value, w.patch);
          docs.put(value, row.key);
        }
      };
      await done(tx);
      if (data.length) {
        newest = data[data.length - 1].updated_at;
        changed ||= newest !== since;
      }
      if (data.length < 200) break;
      from += 200;
    }
    const tx = idb.transaction('meta', 'readwrite');
    tx.objectStore('meta').put(newest || null, 'since');
    tx.objectStore('meta').put(true, 'pulled');
    await done(tx);
    const first = !pulled;
    pulled = true;
    if (changed || first) notify(true);
  };

  let running = null, again = false;
  const sync = () => {
    if (!idb) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    const work = async () => {
      do {
        again = false;
        await push();
        await pull();
      } while (again);
    };
    running = (async () => {
      setStatus('syncing');
      try {
        await (navigator.locks ? navigator.locks.request('piangaom-sync', work) : work());
        await setStatus('ok');
      } catch (e) {
        console.warn('sync', e?.message || e);
        await setStatus(navigator.onLine ? 'error' : 'offline').catch(() => {});
      } finally {
        running = null;
      }
    })();
    return running;
  };

  const snap = (key, value) => ({ id: key.split('/').pop(), exists: value !== undefined, data: () => value, metadata: { fromCache: !pulled } });
  const read = (key) => ask(idb.transaction('docs').objectStore('docs').get(key));
  const readAll = async (path) => {
    const range = IDBKeyRange.bound(path + '/', path + '/\uffff');
    const store = idb.transaction('docs').objectStore('docs');
    const [keys, values] = await Promise.all([ask(store.getAllKeys(range)), ask(store.getAll(range))]);
    return keys.map((k, i) => snap(k, values[i]));
  };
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
      set: (data) => write(key, data),
      update: (data) => write(key, data),
      onSnapshot: (next, error) => listen(async () => snap(key, await read(key)), next, error),
    }),
    collection: (path) => ({
      onSnapshot: (next, error) => listen(async () => ({ docs: await readAll(path), metadata: { fromCache: !pulled } }), next, error),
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
    client,
    status,
    sync,
    async enter(id) {
      if (uid) return;
      uid = id;
      idb = await openDb(id);
      pulled = !!(await ask(idb.transaction('meta').objectStore('meta').get('pulled')));
      if ('BroadcastChannel' in self) {
        channel = new BroadcastChannel(dbName(id));
        channel.onmessage = async () => {
          pulled ||= !!(await ask(idb.transaction('meta').objectStore('meta').get('pulled')));
          notify();
          setStatus();
        };
      }
      ready();
      sync();
      addEventListener('online', sync);
      addEventListener('offline', () => setStatus('offline'));
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync());
      timer = setInterval(() => document.visibilityState === 'visible' && sync(), 30000);
      navigator.storage?.persist?.().catch(() => {});
    },
    // ลบสำเนาในเครื่อง ใช้ตอนออกจากระบบ
    async forget() {
      clearInterval(timer);
      idb?.close();
      idb = null;
      if (uid) await Promise.race([ask(indexedDB.deleteDatabase(dbName(uid))), new Promise((r) => setTimeout(r, 1500))]);
    },
    async use(name) {
      if (name === 'downloads') return downloads;
      await signedIn;
      if (name === 'db') return db;
      if (name === 'user') return { id: async () => 'me' };
      return null;
    },
  };
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
