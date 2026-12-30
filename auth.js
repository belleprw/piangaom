/* หน้าล็อกอินและสถานะการซิงก์ของเว็บแอป */
(() => {
  const store = self.piangaomStore;
  const { client } = store;
  const LAST = 'piangaom-last-user';
  const box = document.createElement('main');
  box.id = 'auth';
  document.body.prepend(box);
  document.body.classList.add('locked');

  const MODES = {
    load: { title: '', go: '' },
    in: { title: 'เข้าสู่ระบบ', go: 'เข้าสู่ระบบ', alt: [['up', 'สร้างบัญชี'], ['forgot', 'ลืมรหัสผ่าน']] },
    up: { title: 'สร้างบัญชี', go: 'สร้างบัญชี', alt: [['in', 'มีบัญชีแล้ว เข้าสู่ระบบ']] },
    forgot: { title: 'ลืมรหัสผ่าน', go: 'ส่งลิงก์ตั้งรหัสใหม่', alt: [['in', 'กลับไปเข้าสู่ระบบ']] },
    reset: { title: 'ตั้งรหัสผ่านใหม่', go: 'บันทึกรหัสผ่าน', alt: [] },
  };
  const ERR = {
    invalid_credentials: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
    email_not_confirmed: 'ยังไม่ได้ยืนยันอีเมล เปิดลิงก์ในอีเมลก่อนแล้วลองใหม่',
    weak_password: 'รหัสผ่านเดาง่ายเกินไป ลองให้ยาวขึ้น',
    same_password: 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม',
    over_email_send_rate_limit: 'ส่งอีเมลบ่อยเกินไป รอประมาณ 1 ชั่วโมงแล้วลองใหม่',
    over_request_rate_limit: 'ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่',
    email_address_invalid: 'อีเมลนี้ใช้ไม่ได้',
    email_address_not_authorized: 'ระบบส่งอีเมลไปที่อยู่นี้ไม่ได้ ใช้อีเมลเดียวกับบัญชี Supabase',
    signup_disabled: 'ปิดรับการสร้างบัญชีแล้ว',
  };
  const explain = (e) =>
    ERR[e.code] ||
    (/signup_closed|saving new user/i.test(e.message) ? 'ระบบนี้มีเจ้าของบัญชีแล้ว สร้างบัญชีเพิ่มไม่ได้'
      : e.name === 'AuthRetryableFetchError' || !navigator.onLine ? 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'
      : 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง');

  let mode = 'load', email = '';
  const art = () => ['icons/icon.svg'].map((s) => `<img src="${s}" width="88" height="88" alt="" style="border:3px solid var(--ink);border-radius:20px">`).join('');
  function show(m, text = '', good) {
    mode = m;
    const x = MODES[m];
    const mail = m !== 'reset', pass = m !== 'forgot';
    box.innerHTML = `<div class="win"><div class="tb"><b>${x.title || 'PiangAom'}</b></div><div class="bd"><div><div class="art">${art()}</div><h1>PiangAom</h1><p class="th">เพียงออม</p></div>${m === 'load' ? '<p class="msg" role="status">กำลังเปิดบัญชีของคุณ…</p>' : `<div><form novalidate>
      ${mail ? '<label>อีเมล<input id="a-mail" type="email" inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false"></label>' : ''}
      ${pass ? `<div class="lb"><label for="a-pass">${m === 'reset' ? 'รหัสผ่านใหม่' : 'รหัสผ่าน'}${m === 'in' ? '' : ' (อย่างน้อย 8 ตัว)'}</label><div class="pw"><input id="a-pass" type="password" autocomplete="${m === 'in' ? 'current-password' : 'new-password'}"><button type="button" id="a-eye" aria-pressed="false">แสดง</button></div></div>` : ''}
      <p class="msg ${good ? 'ok' : 'bad'}" id="a-msg" role="alert"></p><button class="gold" id="a-go">${x.go}</button></form>
      <div class="alt">${x.alt.map(([k, l]) => `<button type="button" class="lnk" data-mode="${k}">${l}</button>`).join('')}</div></div>`}</div></div>`;
    if (m === 'load') return;
    if (mail) box.querySelector('#a-mail').value = email;
    box.querySelector('#a-msg').textContent = text;
  }
  const say = (t) => {
    const m = box.querySelector('#a-msg');
    m.className = 'msg bad';
    m.textContent = t;
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (b) {
      email = box.querySelector('#a-mail')?.value || email;
      show(b.dataset.mode);
    }
    if (e.target.id === 'a-eye') {
      const i = box.querySelector('#a-pass'), on = i.type === 'password';
      i.type = on ? 'text' : 'password';
      e.target.textContent = on ? 'ซ่อน' : 'แสดง';
      e.target.setAttribute('aria-pressed', on);
    }
  });
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pass = box.querySelector('#a-pass')?.value || '', go = box.querySelector('#a-go'), m = mode;
    email = box.querySelector('#a-mail')?.value.trim() || email;
    if (m !== 'reset' && !/^\S+@\S+\.\S+$/.test(email)) return say('กรอกอีเมลให้ถูกต้อง');
    if (m === 'in' && !pass) return say('กรอกรหัสผ่าน');
    if ((m === 'up' || m === 'reset') && pass.length < 8) return say('รหัสผ่านต้องยาวอย่างน้อย 8 ตัว');
    go.disabled = true;
    go.textContent = 'รอสักครู่…';
    const back = location.origin + location.pathname;
    try {
      const { data, error } = await (m === 'in' ? client.auth.signInWithPassword({ email, password: pass })
        : m === 'up' ? client.auth.signUp({ email, password: pass, options: { emailRedirectTo: back } })
        : m === 'forgot' ? client.auth.resetPasswordForEmail(email, { redirectTo: back })
        : client.auth.updateUser({ password: pass }));
      if (error) throw error;
      if (m === 'up' && !data.session) return show('in', 'ส่งอีเมลยืนยันแล้ว เปิดลิงก์ในอีเมล แล้วกลับมาเข้าสู่ระบบ', true);
      if (m === 'forgot') return show('in', 'ถ้ามีบัญชีนี้ ลิงก์ตั้งรหัสใหม่จะส่งไปที่อีเมล', true);
      const user = data.session?.user || data.user;
      if (user) enter(user.id);
    } catch (err) {
      say(explain(err));
      go.disabled = false;
      go.textContent = MODES[m].go;
    }
  });

  const acct = document.getElementById('acct');
  acct.innerHTML = '<span class="st" role="status">กำลังซิงก์</span><button type="button" id="a-out">ออกจากระบบ</button>';
  const st = acct.querySelector('.st'), out = acct.querySelector('#a-out');
  store.status.onchange = ({ state, pending }) => {
    const t = state === 'offline' ? (pending ? `ออฟไลน์ รอซิงก์ ${pending}` : 'ออฟไลน์')
      : state === 'error' ? (pending ? `ซิงก์ไม่ได้ รอ ${pending}` : 'ซิงก์ไม่ได้')
      : pending || state === 'syncing' && st.textContent !== 'ซิงก์แล้ว' ? 'กำลังซิงก์' : 'ซิงก์แล้ว';
    if (st.textContent !== t) st.textContent = t;
  };
  let sure = 0;
  out.onclick = async () => {
    await store.sync();
    if (store.status.pending && !sure) {
      sure = 1;
      out.textContent = `ยังมี ${store.status.pending} รายการไม่ซิงก์ ออกแล้วจะหาย กดอีกครั้งเพื่อออก`;
      setTimeout(() => { sure = 0; out.textContent = 'ออกจากระบบ'; }, 6000);
      return;
    }
    out.disabled = true;
    leaving = true;
    await client.auth.signOut({ scope: 'local' });
    localStorage.removeItem(LAST);
    await store.forget();
    location.replace(location.pathname);
  };

  let inside = false, leaving = false;
  async function enter(id) {
    if (inside) return;
    inside = true;
    localStorage.setItem(LAST, id);
    await store.enter(id);
    box.hidden = true;
    document.body.classList.remove('locked');
  }

  show('load');
  let recovering = /type=recovery/.test(location.hash);
  const linkError = /error_code=|error=/.test(location.hash);
  client.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      recovering = true;
      if (!inside) show('reset');
    }
    // เซสชันถูกยกเลิกจากที่อื่น: ให้ล็อกอินใหม่ ข้อมูลที่รอซิงก์ยังอยู่ในเครื่อง
    if (event === 'SIGNED_OUT' && inside && !leaving) location.reload();
  });
  (async () => {
    const { data, error } = await client.auth.getSession();
    const last = localStorage.getItem(LAST);
    if (data.session) return recovering ? show('reset') : enter(data.session.user.id);
    // ไม่มีเน็ตและโทเคนหมดอายุ: เปิดข้อมูลในเครื่องของบัญชีล่าสุดได้
    if (last && (!navigator.onLine || error?.name === 'AuthRetryableFetchError')) return enter(last);
    show('in', linkError ? 'ลิงก์หมดอายุหรือถูกใช้ไปแล้ว ขอลิงก์ใหม่ได้' : '');
  })().catch(() => show('in', 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'));
})();
