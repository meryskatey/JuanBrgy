/* JuanBrgy login + register UI
   - Validation rules gikan sa JuanBrgy-Website (assets/js/auth.js)
   - Ang tinuod nga login/register moagi gihapon sa login() ug register() sa app.js (Supabase)
   Kinahanglan nga ma-load una ang supabase-js, config.js, app.js, ug lucide. */
if (window.lucide) window.lucide.createIcons();

// Show/hide password buttons
document.querySelectorAll('[data-toggle-password]').forEach(btn => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.togglePassword);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    btn.innerHTML = '<i data-lucide="' + (show ? 'eye-off' : 'eye') + '"></i>';
    if (window.lucide) window.lucide.createIcons();
  });
});

// Each rule returns an error message, or '' when the field is valid.
const rules = {
  fullName: v => {
    const t = v.trim();
    if (t.length < 3) return 'Enter your full name.';
    if (!/^\S+(\s+\S+)+$/.test(t)) return 'Enter your full name (first and last name).';
    return '';
  },
  email: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? '' : 'Enter a valid email address, like juan@email.com.',
  password: v => (v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v)) ? '' : 'Use at least 8 characters with a letter and a number.',
  confirmPassword: (v, form) => v === form.password.value && v !== '' ? '' : 'Passwords do not match.',
  contact: v => /^(09\d{9}|\+639\d{9})$/.test(v.replace(/[\s-]/g, '')) ? '' : 'Enter a valid mobile number, like 09123456789.',
  birthdate: v => {
    if (!v) return 'Select your birthdate.';
    const d = new Date(v), now = new Date();
    return (d > now || now.getFullYear() - d.getFullYear() > 120) ? 'Enter a valid birthdate.' : '';
  },
  address: v => v.trim().length < 5 ? 'Enter your complete address.' : '',
  purok: v => v.trim() === '' ? 'Enter your Purok or Sitio.' : '',
  terms: (v, form) => form.terms.checked ? '' : 'You must agree to continue.',
  loginPassword: v => v === '' ? 'Enter your password.' : '',
  loginEmail: v => {
    const s = v.trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
    const isPhone = /^(09\d{9}|\+639\d{9})$/.test(s.replace(/[\s-]/g, ''));
    return (isEmail || isPhone) ? '' : 'Enter a valid email or mobile number.';
  }
};

function check(form, input) {
  const rule = rules[input.name];
  if (!rule) return true;
  const msg = rule(input.value, form);
  const err = document.getElementById(input.name + '-error');
  input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  if (err) {
    err.querySelector('span').textContent = msg;
    err.classList.toggle('show', !!msg);
  }
  return !msg;
}

function showNotice(kind, text) {
  const n = document.getElementById('formNotice');
  n.className = 'notice show ' + (kind === 'ok' ? 'notice-ok' : 'notice-err');
  n.querySelector('span').textContent = text;
  n.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function hideNotice() { document.getElementById('formNotice').className = 'notice'; }

document.querySelectorAll('form[data-validate]').forEach(form => {
  const mode = form.dataset.validate; // 'login' | 'register'
  const fields = [...form.querySelectorAll('[name]')].filter(f => rules[f.name]);
  fields.forEach(f => {
    f.addEventListener('blur', () => check(form, f));
    f.addEventListener('input', () => { if (f.getAttribute('aria-invalid') === 'true') check(form, f); });
    f.addEventListener('change', () => { if (f.getAttribute('aria-invalid') === 'true') check(form, f); });
  });
  // Kung nausab ang password, i-recheck ang confirm password
  if (form.password && form.confirmPassword) {
    form.password.addEventListener('input', () => { if (form.confirmPassword.value) check(form, form.confirmPassword); });
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    hideNotice();
    const results = fields.map(f => check(form, f));
    if (results.includes(false)) { form.querySelector('[aria-invalid="true"]').focus(); return; }

    const btn = form.querySelector('button[type="submit"]');
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = mode === 'login' ? 'Logging in…' : 'Creating account…';
    try {
      if (mode === 'login') {
        await login(form.loginEmail.value.trim(), form.loginPassword.value);
        location.href = 'dashboard.html';
      } else {
        // Ang Purok gi-apil sa address aron dili na usbon ang profiles table
        const address = form.purok.value.trim() + ', ' + form.address.value.trim().replace(/\s*\n\s*/g, ' ');
        await register({
          fullName: form.fullName.value.trim(),
          email: form.email.value.trim(),
          phone: form.contact.value.replace(/[\s-]/g, ''),
          address,
          password: form.password.value,
          birthdate: form.birthdate.value,
          gender: form.gender.value
        });
        location.href = 'dashboard.html';
      }
    } catch (err) {
      // Kung naka-on ang email confirmation, ang register() mo-throw og success message
      const ok = /^Na-register na/.test(err.message || '');
      showNotice(ok ? 'ok' : 'err', err.message || String(err));
    } finally {
      btn.disabled = false; btn.textContent = label;
    }
  });
});
