/* JuanBrgy shared script (Supabase version)
   Kinahanglan nga ma-load una ang supabase-js, config.js, ug lucide. */
const OFFICE = {
  name: 'Barangay Busay, Pinamungajan, Cebu',
  place: 'Pinamungajan City, Cebu',
  address: 'Purok Gumamela, Brgy. Busay, Pinamungajan City, Cebu',
  phones: [{ label: 'Barangay Hall', num: '0992 231 0980' }],
   emergency: [
    { label: 'National Emergency Hotline', num: '911' },
    { label: 'LDRRM / Rescue Hotline', num: '0949-802-4194' },
    { label: 'LDRRM Office', num: '(032) 468-9686' },
    { label: 'BFP-Pinamungajan', num: '(032) 468-9072' },
    { label: 'Bureau of Fire Hotline', num: '0968-200-6834' },
    { label: 'Police Station', num: '(032) 468-9689' },
    { label: 'Police Hotline', num: '0998-598-6364' },
    { label: 'Rural Health Unit (RHU)', num: '(032) 468-9458' },
    { label: 'District Hospital (ER)', num: '0942-404-4797' }
  ],
  email: 'sbbusaypinamungajan@gmail.com',
  hours: 'Monday–Sunday, 8:00 AM – 5:00 PM',
  openDays: [0, 1, 2, 3, 4, 5, 6], openHour: 8, closeHour: 17,
  slots: ['08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM', '01:00 PM', '02:00 PM', '03:00 PM', '04:00 PM'],
  perSlot: 3 // kinahanglan parehas sa limit sa schema.sql
};

/* ---------- helpers ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const fmtDate = v => new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T00:00:00' : v).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
const fmtDateTime = iso => new Date(iso).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const must = r => { if (r.error) throw new Error(r.error.message || String(r.error)); return r.data; };

/* ---------- supabase client ---------- */
const CFG = window.JUANBRGY_CONFIG || {};
const configured = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && !/YOUR_/.test(CFG.SUPABASE_URL + CFG.SUPABASE_ANON_KEY));
const sb = (configured && window.supabase) ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;
function banner(msg) {
  const d = document.createElement('div');
  d.style.cssText = 'background:#b3261e;color:#fff;padding:12px 16px;text-align:center;font:600 14px system-ui';
  d.textContent = msg; document.body.prepend(d);
}
if (!sb) banner('Wala pa na-set ang Supabase. Ablihi ang config.js ug ibutang ang imong SUPABASE_URL ug SUPABASE_ANON_KEY.');
const needSb = () => { if (!sb) throw new Error('Wala pa na-set ang Supabase config (config.js).'); };

/* ---------- auth ---------- */
let _profile = null;
async function currentProfile() {
  if (!sb) return null;
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { _profile = null; return null; }
  if (_profile && _profile.id === session.user.id) return _profile;
  const r = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
  if (r.error) throw new Error(r.error.message);
  _profile = r.data ? { ...r.data, email: session.user.email }
    : { id: session.user.id, role: 'resident', full_name: session.user.email, email: session.user.email, phone: '', address: '' };
  return _profile;
}
const normalizePhone = v => v.replace(/[\s-]/g, '').replace(/^\+63/, '0');
async function register(f) {
  needSb();
  const phone = normalizePhone(f.phone);
  const dup = await sb.rpc('phone_exists', { p_phone: phone });
  if (dup.data === true) throw new Error('Naa nay account nga naka-rehistro niini nga mobile number.');
  const r = await sb.auth.signUp({ email: f.email, password: f.password, options: { data: { full_name: f.fullName, phone, address: f.address } } });
  if (r.error) {
    if (/duplicate|unique|database error/i.test(r.error.message)) throw new Error('Naa nay account nga naka-rehistro niini nga mobile number o email.');
    throw new Error(r.error.message);
  }
  if (!r.data.session) throw new Error('Na-register na! Susiha ang imong email para i-confirm ang account, dayon mag-log in.');
}
async function login(idOrPhone, password) {
  needSb();
  let email = idOrPhone.trim();
  if (!email.includes('@')) {
    const r = await sb.rpc('email_for_phone', { p_phone: normalizePhone(email) });
    if (r.error || !r.data) throw new Error('Walay account nga naka-rehistro niini nga mobile number.');
    email = r.data;
  }
  const r2 = await sb.auth.signInWithPassword({ email, password });
  if (r2.error) throw new Error('Sayop ang email/mobile number o password.');
}
async function logout() { if (sb) await sb.auth.signOut(); _profile = null; location.href = 'index.html'; }

async function requestPasswordReset(idOrPhone) {
  needSb();
  let email = idOrPhone.trim();
  if (!email.includes('@')) {
    const r = await sb.rpc('email_for_phone', { p_phone: normalizePhone(email) });
    if (r.error || !r.data) throw new Error('Walay account nga naka-rehistro niini nga mobile number.');
    email = r.data;
  }
  const redirectTo = location.origin + location.pathname.replace(/[^/]*$/, '') + 'reset-password.html';
  const r2 = await sb.auth.resetPasswordForEmail(email, { redirectTo });
  if (r2.error) throw new Error(r2.error.message);
}
async function confirmPasswordReset(newPassword) {
  needSb();
  const r = await sb.auth.updateUser({ password: newPassword });
  if (r.error) throw new Error(r.error.message);
}

/* ---------- blockchain (hash chain, gi-verify sa browser) ---------- */
const blockHash = b => sha256(b.idx + '|' + b.ts + '|' + b.data + '|' + b.prev_hash);
async function verifyChain(rows) {
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].hash !== await blockHash(rows[i])) return { valid: false, at: rows[i].idx, reason: 'Block data was altered' };
    if (i === 0 ? rows[i].prev_hash !== '0'.repeat(64) : rows[i].prev_hash !== rows[i - 1].hash) return { valid: false, at: rows[i].idx, reason: 'Chain link is broken' };
  }
  return { valid: true };
}
async function loadChain() { return must(await sb.from('chain').select('*').order('idx', { ascending: true })); }

/* ---------- office hours / live agent ---------- */
function manilaNow() {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', weekday: 'short', hour: 'numeric', hour12: false }).formatToParts(new Date());
  const wd = parts.find(p => p.type === 'weekday').value; const hr = parseInt(parts.find(p => p.type === 'hour').value, 10) % 24;
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(wd), hour: hr };
}
const agentOnline = () => { const n = manilaNow(); return OFFICE.openDays.includes(n.day) && n.hour >= OFFICE.openHour && n.hour < OFFICE.closeHour; };
function contactText() { return OFFICE.phones.map(p => '• ' + p.label + ': ' + p.num).join('\n') + '\n• Email: ' + OFFICE.email + '\n• Hours: ' + OFFICE.hours; }

/* ---------- JuanAI (rule-based; ang requirements gikan sa database) ---------- */
let _reqCache = null;
async function getRequirements() { if (!_reqCache) _reqCache = must(await sb.from('requirements').select('*').order('name')); return _reqCache; }
function reqText(r) { return r.name + ' (' + r.fee + ', ' + r.processing + ')\nRequirements:\n' + r.items.map((x, i) => (i + 1) + '. ' + x).join('\n'); }
async function juanAI(q) {
  const t = q.toLowerCase(); const reqs = await getRequirements();
  const has = (...w) => w.some(x => t.includes(x));
  if (/\b(hi|hello|hey|helo|hallo|kumusta|musta|mustasa|maayong\s+(buntag|udto|hapon|gabii)|good\s+(morning|afternoon|evening))\b/.test(t) && t.length < 30)
    return { text: 'Kumusta! Ako si JuanAI. Makatabang ko sa requirements sa certificates, schedule, libreng tambal, ug contact numbers sa barangay. Unsay matabang nako nimo?' };
   // Specific nga numero: ipakita lang ang gipangutana
  const show = (title, list) => ({ text: title + '\n' + list.map(p => '• ' + p.label + ': ' + p.num).join('\n') });
  if (has('peace', 'tanod', 'pulis', 'police', 'krimen', 'crime', 'nakawan', 'kawatan', 'holdap', 'away', 'gubat', 'violence', 'abuso', 'abuse', 'emergency', '911', 'sunog', 'nasunog', 'fire', 'bfp', 'ambulansya', 'ambulance', 'aksidente', 'accident', 'rescue', 'tabang', 'help', 'disaster', 'baha', 'linog', 'bagyo', 'ldrrm', 'hotline')) {
    return { text: 'Peace & Order / Emergency Hotlines\n\n' + OFFICE.emergency.map(p => '• ' + p.label + ': ' + p.num).join('\n') +
      '\n\nKung naay hulga sa kinabuhi, tawag dayon sa atong hotline.' };
  }
  if (has('nurse', 'midwife', 'bhw', 'rhu') || ((has('health', 'ospital', 'hospital')) && !has('medicine', 'tambal', 'gamot', 'paracetamol', 'libre')))
    return show('Rural Health Unit (RHU)', OFFICE.emergency.filter(p => /health/i.test(p.label)));
  if (has('hall', 'kapitan', 'captain'))
    return { text: 'Barangay Hall\n' + OFFICE.phones.filter(p => /hall/i.test(p.label)).map(p => '• ' + p.label + ': ' + p.num).join('\n') + '\nAddress: ' + OFFICE.address + '\nOras: ' + OFFICE.hours };

  const kw = { 'business': 'business clearance', 'residency': 'certificate of residency', 'indigency': 'certificate of indigency', 'clearance': 'barangay clearance' };
  const hit = reqs.find(r => t.includes(r.id)) || reqs.find(r => r.id === (kw[Object.keys(kw).find(k => t.includes(k))] || ''));
  if (hit) return { text: reqText(hit) + '\n\nPwede ka mag-schedule sa Certificates page para dili ka mapuno sa opisina.', link: ['certificates.html', 'Open Certificates'] };
  if (has('requirement', 'kinahanglan', 'dad-on', 'certificate', 'clearance', 'document', 'papel', 'sertipiko'))
    return { text: 'Kini ang available nga documents:\n' + reqs.map(r => '• ' + r.name + ' – ' + r.fee).join('\n') + '\n\nUnsa sa mga niini ang kinahanglan nimo? Isulat lang ang ngalan para makita ang requirements.', link: ['certificates.html', 'See all requirements'] };
  if (has('schedule', 'iskedyul', 'appointment', 'book', 'magpa', 'mag-schedule', 'kanus-a'))
    return { text: 'Pwede ka mag-schedule sa Certificates page: pilia ang dokumento, petsa, ug oras. Dili na ka mag-line sa opisina.', link: ['certificates.html', 'Schedule now'] };
  if (has('medicine', 'tambal', 'gamot', 'paracetamol', 'libre', 'health center'))
    return { text: 'Naay libreng tambal sa barangay (depende sa stock). Tan-awa ang listahan, stock, ug schedule sa Medicines page.', link: ['medicines.html', 'View medicines'] };
  if (has('contact', 'number', 'call', 'tawag', 'telepono', 'phone', 'email', 'address', 'asa', 'hours', 'oras', 'open'))
    return { text: 'Contact sa barangay:\n' + contactText() + '\nAddress: ' + OFFICE.address };
  if (has('verify', 'authentic', 'peke', 'fake', 'blockchain', 'tinuod'))
    return { text: 'Matan-aw nimo kung tinuod ang certificate sa Released Certificates page. I-type ang reference number ug i-check sa blockchain record.', link: ['released.html', 'Verify certificate'] };
  if (has('announcement', 'balita', 'advisory', 'event'))
    return { text: 'Ang pinakabag-ong announcements naa sa Dashboard.', link: ['dashboard.html', 'Open Dashboard'] };
  if (has('agent', 'staff', 'tawo', 'human', 'officer', 'live'))
    return { text: 'Pwede ka mag-message sa barangay staff sa Messages page. Isulat ang imong pangutana ug makita nimo didto ang ilang tubag.\n\n' + (agentOnline() ? 'Naa karon ang opisina (' + OFFICE.hours + ').' : 'Sirado ang opisina karon, tubagon ka inig ' + OFFICE.hours + '.') + '\n\nContact:\n' + contactText(), link: ['messages.html', 'Mag-message sa staff'] };

  // Wala masabti: DILI i-send nga automatic sa staff. Ihatag ang details ug link sa Messages.
  return {
    text: 'Pasaylo, wala ko makasiguro sa tubag ana.\n\n' +
      (agentOnline() ? 'Naa karon ang barangay hall (' + OFFICE.hours + '). Pwede ka motawag o moadto:' : 'Sirado ang opisina karon, tubagon ka inig ' + OFFICE.hours + '. Pwede ka mag-message sa staff:') +
      '\n' + contactText() + '\nAddress: ' + OFFICE.address,
    link: ['messages.html?q=' + encodeURIComponent(q), 'Mag-message sa staff']
  };
}
async function agentReply(q, store) {
  if (store) { try { await sb.from('inquiries').insert({ question: q }); } catch (e) { } }
  const online = agentOnline();
  const lead = store ? 'Pasaylo, wala ko makasiguro sa tubag ana. Gi-send nako ang imong pangutana sa staff, ug makita nimo ang tubag sa Messages page.\n\n' : '';
  return online
    ? { text: lead + 'Naa karon ang barangay hall (' + OFFICE.hours + '). Pwede ka motawag o moadto:\n' + contactText(), link: ['messages.html', 'Open Messages'] }
    : { text: lead + 'Sirado ang opisina karon. Tubagon ka sa staff inig ' + OFFICE.hours + '. Pwede pud ka mag-schedule og appointment:\n' + contactText(), link: ['messages.html', 'Open Messages'] };
}

/* ---------- notifications: realtime + unread badge + sound ---------- */
let _ac = null, _unread = [], _ch = null, _rtOk = false, _me = null;
const _baseTitle = document.title.replace(/^\(\d+\)\s/, '');
document.addEventListener('pointerdown', () => {
  try { if (!_ac) _ac = new (window.AudioContext || window.webkitAudioContext)(); if (_ac.state === 'suspended') _ac.resume(); } catch (e) { }
});
const soundOn = () => { try { return localStorage.getItem('jb_sound') !== 'off'; } catch (e) { return true; } };
function setSound(v) { try { localStorage.setItem('jb_sound', v ? 'on' : 'off'); } catch (e) { } }
function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 4000);
}

async function refreshUnread() {
  if (!sb) return;
  try { _unread = (must(await sb.rpc('unread_threads')) || []).map(r => r.inquiry_id); } catch (e) { return; }
  const a = document.querySelector('.side-link[href="messages.html"]');
  if (a) {
    let b = a.querySelector('.nbadge');
    if (_unread.length) { if (!b) { b = document.createElement('span'); b.className = 'nbadge'; a.appendChild(b); } b.textContent = _unread.length; }
    else if (b) b.remove();
  }
  document.title = (_unread.length ? '(' + _unread.length + ') ' : '') + _baseTitle;
  if (typeof window.onUnreadChange === 'function') window.onUnreadChange(_unread);
}
// Ang page (hal. messages.html) pwede mag-set sa window.onLive(kind, payload) -> true kung nahuman na (walay beep)
async function _live(kind, p) {
  let handled = false;
  try { if (typeof window.onLive === 'function') handled = !!(await window.onLive(kind, p)); } catch (e) { }
  const n = p && p.new;
  const fromOther = kind === 'message' ? !!n && n.is_staff !== (_me.role === 'admin')
                  : kind === 'inquiry' ? !!n && p.eventType === 'INSERT' && _me.role === 'admin' && n.user_id !== _me.id : false;
  if (fromOther && !handled) beep();
  await refreshUnread();
}
async function _liveReq(p) {
  const o = p.old, n = p.new;
  if (!o || !n || o.status === n.status || _me.role === 'admin') return;
  toast('Update sa imong request (' + n.ref + '): ' + n.status);
  beep();
}
function startRealtime(u) {
  _me = u; refreshUnread();
  if (_ch || !sb || typeof sb.channel !== 'function') return;
  try {
    _ch = sb.channel('jb-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, p => _live('message', p))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inquiries' }, p => _live('inquiry', p))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'requests' }, p => _liveReq(p))
      .subscribe(st => { _rtOk = st === 'SUBSCRIBED'; });
  } catch (e) { _rtOk = false; }
  // backup: kung dili mugana ang Realtime, mag-check kada 8s; kung mugana, kada 60s
  let tick = 0;
  setInterval(() => { tick++; if (!document.hidden && (!_rtOk ? tick % 2 === 0 : tick % 15 === 0)) refreshUnread(); }, 4000);
}

/* ---------- shell (sidebar + topbar + auth guard) ---------- */
function fatal(e) {
  const el = $('#shell') || document.body;
  el.insertAdjacentHTML('afterbegin', '<div class="msg err" style="margin:16px">May problema sa koneksyon: ' + esc(e.message || e) + '</div>');
}
async function shell(active, opts = {}) {
  if (!sb) return null;
  let u;
  try { u = await currentProfile(); } catch (e) { fatal(e); return null; }
  if (!u) { location.href = 'login.html'; return null; }
  if (opts.adminOnly && u.role !== 'admin') { location.href = 'dashboard.html'; return null; }

  const links = [
    ['dashboard.html', 'Dashboard', 'layout-dashboard'],
    ['chat.html', 'JuanAI', 'bot'],
    ['messages.html', 'Messages', 'message-square'],
    ['medicines.html', 'Medicines', 'pill'],
    ['certificates.html', 'Certificates', 'file-text'],
    ['released.html', 'Released', 'badge-check'],
    ['profile.html', 'Profile', 'user']
  ];

  if (u.role === 'admin') links.splice(3, 0, ['help-requests.html', 'Help Requests', 'life-buoy']);

  const cur = links.find(l => l[0] === active);
  const initial = (u.full_name || u.email || '?').trim().charAt(0).toUpperCase();
  const shortName = (u.full_name || u.email || '').split(/[ @]/)[0];

  document.body.classList.add('app');
  $('#shell').innerHTML = `
    <aside class="sidebar" id="sidebar">
      <a class="brand brand-light" href="dashboard.html">
        <span class="brand-mark"><i data-lucide="map-pin"></i></span>
        <span class="brand-name">JuanBrgy</span>
      </a>
      <nav class="side-nav">
        ${links.map(l => `<a class="side-link ${l[0] === active ? 'active' : ''}" href="${l[0]}"><i data-lucide="${l[2]}"></i> ${l[1]}</a>`).join('')}
      </nav>
      <div class="side-foot">
        <button class="side-link" id="logoutBtn"><i data-lucide="log-out"></i> Log out</button>
      </div>
    </aside>
    <div class="overlay" id="overlay"></div>
    <header class="topbar">
      <button class="icon-btn menu-btn" id="menuBtn" aria-label="Menu"><i data-lucide="menu"></i></button>
      <span class="topbar-title">${esc(cur ? cur[1] : '')}</span>
      <div class="topbar-right">
        <div class="user-chip"><span class="user-avatar">${esc(initial)}</span><span class="user-name">${esc(shortName)}</span></div>
      </div>
    </header>`;

  const side = $('#sidebar'), ov = $('#overlay');
  $('#menuBtn').onclick = () => { side.classList.add('open'); ov.classList.add('show'); };
  ov.onclick = () => { side.classList.remove('open'); ov.classList.remove('show'); };
  $('#logoutBtn').onclick = logout;

  if (window.lucide) lucide.createIcons();
  startRealtime(u);
  return u;
}
function footer() { return `<div class="footer">© 2026 JuanBrgy • ${esc(OFFICE.place)} • A student project</div>`; }
