/* Efeitos visuais: entrada do topo, revelar ao rolar, parallax e inclinação */
(() => {
  const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const raiz = document.documentElement;
  if (reduz) return;
  raiz.classList.add('fx');

  // Nome "Georgia" letra por letra
  const nome = document.querySelector('.hero-nome');
  if (nome && !nome.querySelector('span, img')) {
    const t = nome.textContent;
    nome.setAttribute('aria-label', t);
    nome.innerHTML = [...t].map((c, i) => `<span aria-hidden="true" style="--i:${i}">${c}</span>`).join('');
  }
  requestAnimationFrame(() => raiz.classList.add('fx-pronto'));

  // Revelar ao rolar
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => {
    es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visivel'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -4% 0px', threshold: 0.01 }) : null;

  function observar(raizBusca = document) {
    raizBusca.querySelectorAll('.revela:not(.visivel)').forEach(el => io ? io.observe(el) : el.classList.add('visivel'));
  }
  window.Efeitos = {
    // chamado pela grade depois de renderizar
    cards(grade) {
      [...grade.children].forEach((li, i) => { li.classList.add('revela'); li.style.setProperty('--d', (i % 4) * 70 + 'ms'); });
      observar(grade);
    },
  };
  document.querySelectorAll('.banner, .catalogo-cabeca, .como-cabeca, .passos li').forEach((el, i) => {
    el.classList.add('revela');
    if (el.matches('.passos li')) el.style.setProperty('--d', [...el.parentNode.children].indexOf(el) * 110 + 'ms');
  });
  observar();
  // segurança: nada fica escondido se o observador falhar
  setTimeout(() => document.querySelectorAll('.revela').forEach(el => {
    if (el.getBoundingClientRect().top < innerHeight) el.classList.add('visivel');
  }), 1800);

  // Parallax suave no topo
  const fundo = document.querySelector('.hero-fundo');
  const arco = document.querySelector('.hero-arco');
  const vitrine = document.querySelector('.hero-vitrine');
  const bannerFoto = document.querySelector('.banner');
  let pedido = false;
  function rolar() {
    pedido = false;
    const y = scrollY;
    if (y < innerHeight * 1.2) {
      if (fundo) fundo.style.transform = `translate3d(0, ${y * -0.12}px, 0) scale(1.04)`;
      if (arco) arco.style.transform = `translate3d(0, ${y * -0.06}px, 0)`;
      if (vitrine) vitrine.style.setProperty('--py', `${y * -0.08}px`);
    }
    if (bannerFoto) {
      const r = bannerFoto.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) {
        const p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
        bannerFoto.style.setProperty("--bp", `${p * -16}px`);
      }
    }
  }
  addEventListener('scroll', () => { if (!pedido) { pedido = true; requestAnimationFrame(rolar); } }, { passive: true });
  rolar();

  // Inclinação dos perfumes do topo seguindo o mouse (só computador)
  if (vitrine && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const hero = document.querySelector('.hero');
    hero.addEventListener('mousemove', e => {
      const r = hero.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      vitrine.style.setProperty('--rx', `${y * -6}deg`);
      vitrine.style.setProperty('--ry', `${x * 8}deg`);
    });
    hero.addEventListener('mouseleave', () => { vitrine.style.setProperty('--rx', '0deg'); vitrine.style.setProperty('--ry', '0deg'); });
  }
})();
