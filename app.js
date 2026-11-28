/* JuanBrgy shared script (Supabase version)
   Kinahanglan nga ma-load una ang supabase-js ug config.js. */
const OFFICE = {
  name: 'Barangay [Pangalan sa Barangay]',
  place: 'Bogo City, Cebu',
  address: '[Barangay Hall Address], Bogo City, Cebu',
  phones: [{ label: 'Barangay Hall', num: '[0900 000 0000]' }, { label: 'Barangay Health Center', num: '[0900 000 0001]' }, { label: 'Peace & Order / Tanod', num: '[0900 000 0002]' }],
  email: '[official email]',
  hours: 'Monday–Friday, 8:00 AM – 5:00 PM',
  openDays: [1, 2, 3, 4, 5], openHour: 8, closeHour: 17,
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
async function register(f) {
  needSb();
  const meta = { full_name: f.fullName, phone: f.phone, address: f.address };
  if (f.birthdate) meta.birthdate = f.birthdate;   // metadata ra; wala sa profiles table
  if (f.gender) meta.gender = f.gender;
  const r = await sb.auth.signUp({ email: f.email, password: f.password, options: { data: meta } });
  if (r.error) throw new Error(r.error.message);
  if (!r.data.session) throw new Error('Na-register na! Susiha ang imong email para i-confirm ang account, dayon mag-log in.');
}
async function login(email, password) {
  needSb();
  const r = await sb.auth.signInWithPassword({ email, password });
  if (r.error) throw new Error('Sayop ang email o password.');
}
async function logout() { if (sb) await sb.auth.signOut(); _profile = null; location.href = 'index.html'; }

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
  if (has('hello', 'hi ', 'hi!', 'kumusta', 'maayong', 'good morning', 'good afternoon') && t.length < 30)
    return { text: 'Kumusta! Ako si JuanAI. Makatabang ko sa requirements sa certificates, schedule, libreng tambal, ug contact numbers sa barangay.' };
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
  if (has('agent', 'staff', 'tawo', 'human', 'officer'))
    return agentReply(q, false);
  return agentReply(q, true);
}
async function agentReply(q, store) {
  if (store) { try { await sb.from('inquiries').insert({ question: q }); } catch (e) { } }
  const online = agentOnline();
  const lead = store ? 'Pasaylo, wala ko makasiguro sa tubag ana, gi-save nako ang imong pangutana para makita sa staff.\n\n' : '';
  return online
    ? { text: lead + 'Naa karon ang live agent sa barangay hall (' + OFFICE.hours + '). Pwede ka motawag o moadto:\n' + contactText() }
    : { text: lead + 'Wala pay live agent karon. Ang barangay hall bukas ' + OFFICE.hours + '. Pwede ka mag-schedule og appointment o motawag sa opisina inig bukas:\n' + contactText(), link: ['certificates.html', 'Schedule an appointment'] };
}

/* ---------- shell (header/nav + auth guard) ---------- */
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
    ['dashboard.html', 'Dashboard', 'layout-dashboard'], ['chat.html', 'JuanAI', 'bot'],
    ['medicines.html', 'Medicines', 'pill'], ['certificates.html', 'Certificates', 'file-text'],
    ['released.html', 'Released', 'badge-check'], ['profile.html', 'Profile', 'user']
  ];
  const current = links.find(l => l[0] === active);
  const nm = (u.full_name || u.email || 'Resident').trim();
  const initials = nm.split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || 'J';
  document.body.classList.add('app');
  $('#shell').innerHTML = `
    <aside class="sidebar" id="sidebar" aria-label="Main navigation">
      <a href="dashboard.html" class="brand"><span class="brand-mark"><i data-lucide="map-pin"></i></span><span class="brand-name">JuanBrgy</span></a>
      <nav class="side-nav">${links.map(l => `<a href="${l[0]}" class="side-link ${l[0] === active ? 'active' : ''}"${l[0] === active ? ' aria-current="page"' : ''}><i data-lucide="${l[2]}"></i> ${l[1]}</a>`).join('')}</nav>
      <div class="side-foot"><button type="button" class="side-link" id="sideLogout"><i data-lucide="log-out"></i> Log out</button></div>
    </aside>
    <div class="overlay" id="overlay"></div>
    <header class="topbar">
      <button type="button" class="icon-btn menu-btn" id="menuBtn" aria-label="Open menu"><i data-lucide="menu"></i></button>
      <div class="topbar-title">${esc(current ? current[1] : 'JuanBrgy')}</div>
      <div class="topbar-right"><div class="user-chip"><span class="user-avatar">${esc(initials)}</span><span class="user-name">${esc(nm)}${u.role === 'admin' ? ' <span class="badge b-info">Staff</span>' : ''}</span></div></div>
    </header>`;
  const sidebar = $('#sidebar'), overlay = $('#overlay');
  const setSidebar = open => { sidebar.classList.toggle('open', open); overlay.classList.toggle('show', open); };
  $('#menuBtn').addEventListener('click', () => setSidebar(true));
  overlay.addEventListener('click', () => setSidebar(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setSidebar(false); });
  $('#sideLogout').addEventListener('click', logout);
  if (window.lucide) window.lucide.createIcons();
  return u;
}
function footer() { return `<div class="footer">© 2026 JuanBrgy • ${esc(OFFICE.place)} • A student project</div>`; }
