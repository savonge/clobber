document.querySelector('.menu button').onclick = e => { e.stopPropagation(); document.querySelector('.menu').classList.toggle('open'); };
document.addEventListener('click', () => document.querySelector('.menu').classList.remove('open'));
const m = document.querySelector('.modal');
document.querySelectorAll('[data-modal]').forEach(b => b.onclick = () => m.classList.add('open'));
m && (m.onclick = e => { if (e.target === m || e.target.dataset.close !== undefined) m.classList.remove('open'); });
