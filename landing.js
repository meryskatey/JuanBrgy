// JuanBrgy landing page script (gikan sa JuanBrgy-Website/assets/js/main.js)
if (window.lucide) window.lucide.createIcons();
const icons = () => { if (window.lucide) window.lucide.createIcons(); };

const header = document.getElementById('siteHeader');
const navToggle = document.getElementById('navToggle');
const navLinks = document.getElementById('navLinks');

// Mobile menu: open/close, ug usba ang icon + accessibility label
function setMenu(open) {
  navLinks.classList.toggle('open', open);
  navToggle.setAttribute('aria-expanded', open);
  navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  navToggle.innerHTML = '<i data-lucide="' + (open ? 'x' : 'menu') + '"></i>';
  icons();
}
navToggle.addEventListener('click', () => setMenu(!navLinks.classList.contains('open')));
navLinks.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

// Border/shadow sa header inig scroll
function onScroll() { header.classList.toggle('scrolled', window.scrollY > 8); }
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// I-highlight ang nav link sa section nga nakita karon
const links = navLinks.querySelectorAll(':scope > a');
const sections = [...links].map(a => document.querySelector(a.getAttribute('href')));
const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      links.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id));
    }
  });
}, { rootMargin: '-45% 0px -50% 0px' });
sections.forEach(s => s && observer.observe(s));

document.getElementById('year').textContent = new Date().getFullYear();
