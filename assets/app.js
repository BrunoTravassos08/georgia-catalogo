(() => {
  const { preco, esc, img, linkZap, semAcento, precoBase } = window.Comum;
  const $ = s => document.querySelector(s);

  let dados = { config: {}, marcas: [], categorias: [], produtos: [] };
  let produtos = [];
  const filtro = { marca: '', categoria: '', busca: '', ordem: 'destaque' };

  const reduzMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Carregar dados ---------- */
  async function carregar() {
    try {
      const r = await fetch('produtos.json?v=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      dados = await r.json();
    } catch (e) {
      $('#grade').innerHTML = '<li class="erro">Não foi possível carregar os produtos agora. Atualize a página em instantes.</li>';
      return;
    }
    produtos = (dados.produtos || []).filter(p => p.ativo !== false);
    aplicarConfig();
    montarVitrine();
    montarFiltros();
    renderizar();
    abrirPeloEndereco();
  }

  function zapGeral(texto) {
    return linkZap(dados.config?.whatsapp, texto ?? `Olá, ${dados.config?.nome || 'Georgia'}! Vi seu catálogo e quero saber mais.`);
  }

  function aplicarConfig() {
    document.querySelectorAll('[data-zap]').forEach(a => { a.href = zapGeral(); });
    const c = dados.config || {};
    const info = [c.cidade, c.whatsappExibicao].filter(Boolean).join(' · ');
    if (info) $('#rodape-info').textContent = 'Revendedora Natura, O Boticário e Avon · ' + info;
  }

  /* ---------- Vitrine do topo (produtos em destaque) ---------- */
  function montarVitrine() {
    const destaques = produtos.filter(p => p.destaque && p.imagens?.length).slice(0, 3);
    const lista = destaques.length ? destaques : produtos.filter(p => p.imagens?.length).slice(0, 3);
    $('#vitrine').innerHTML = lista.map((p, i) => `
      <button class="vitrine-item v${i}" data-id="${esc(p.id)}" aria-label="Ver ${esc(p.nome)}">
        <img src="${esc(img(p.imagens[0]))}" alt="" loading="eager">
        <span class="vitrine-legenda"><em>${esc(p.marca)}</em>${esc(p.nome)}</span>
      </button>`).join('');
    $('#vitrine').querySelectorAll('button').forEach(b => b.addEventListener('click', () => abrir(b.dataset.id)));
  }

  /* ---------- Filtros ---------- */
  function montarFiltros() {
    const marcasUsadas = (dados.marcas || []).filter(m => produtos.some(p => p.marca === m));
    $('#filtro-marcas').innerHTML = ['', ...marcasUsadas].map(m =>
      `<button type="button" data-marca="${esc(m)}" aria-pressed="${filtro.marca === m}">${m ? esc(m) : 'Todas as marcas'}</button>`).join('');

    const catsUsadas = (dados.categorias || []).filter(c => produtos.some(p => p.categoria === c));
    $('#filtro-categorias').innerHTML = ['', ...catsUsadas].map(c =>
      `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${filtro.categoria === c}">${c ? esc(c) : 'Tudo'}</button>`).join('');
  }

  $('#filtro-marcas').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    filtro.marca = b.dataset.marca;
    $('#filtro-marcas').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    renderizar();
  });
  $('#filtro-categorias').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    filtro.categoria = b.dataset.cat;
    $('#filtro-categorias').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    renderizar();
  });
  let tBusca;
  $('#busca').addEventListener('input', e => {
    clearTimeout(tBusca);
    tBusca = setTimeout(() => { filtro.busca = e.target.value; renderizar(); }, 120);
  });
  $('#ordem').addEventListener('change', e => { filtro.ordem = e.target.value; renderizar(); });
  $('#limpar').addEventListener('click', () => {
    Object.assign(filtro, { marca: '', categoria: '', busca: '' });
    $('#busca').value = '';
    montarFiltros(); renderizar();
  });

  /* ---------- Grade de produtos ---------- */
  function filtrar() {
    const termo = semAcento(filtro.busca.trim());
    let lista = produtos.filter(p =>
      (!filtro.marca || p.marca === filtro.marca) &&
      (!filtro.categoria || p.categoria === filtro.categoria) &&
      (!termo || semAcento([p.nome, p.marca, p.categoria, p.descricao].join(' ')).includes(termo)));
    const pb = p => precoBase(p) ?? Infinity;
    const ord = {
      destaque: (a, b) => (b.destaque === true) - (a.destaque === true),
      menor: (a, b) => pb(a) - pb(b),
      maior: (a, b) => pb(b) - pb(a),
      nome: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR'),
    }[filtro.ordem];
    return lista.slice().sort(ord);
  }

  function textoPreco(p) {
    const precos = [p.preco, ...(p.tamanhos || []).map(t => t.preco)].filter(v => typeof v === 'number');
    const distintos = new Set(precos);
    const base = precoBase(p);
    if (base == null) return '<span class="preco-atual">Consulte</span>';
    const aPartir = distintos.size > 1 ? '<small>a partir de</small> ' : '';
    const antigo = p.precoAntigo && distintos.size <= 1 ? ` <s>${preco(p.precoAntigo)}</s>` : '';
    return `<span class="preco-atual">${aPartir}${preco(base)}</span>${antigo}`;
  }

  function renderizar() {
    const lista = filtrar();
    const n = lista.length;
    $('#contagem').textContent = n === 1 ? '1 produto' : `${n} produtos`;
    $('#vazio').hidden = n > 0;
    $('#grade').innerHTML = lista.map(p => {
      const capa = p.imagens?.[0];
      const tam = (p.tamanhos || []).map(t => t.rotulo).filter(Boolean);
      return `
      <li>
        <button class="card" data-id="${esc(p.id)}">
          <span class="card-foto">
            ${capa ? `<img src="${esc(img(capa))}" alt="" loading="lazy">` : '<span class="sem-foto">Sem foto</span>'}
            ${p.selo ? `<span class="selo">${esc(p.selo)}</span>` : ''}
          </span>
          <span class="card-info">
            <span class="card-marca">${esc(p.marca)}</span>
            <span class="card-nome">${esc(p.nome)}</span>
            ${tam.length ? `<span class="card-tam">${tam.map(esc).join(' / ')}</span>` : ''}
            <span class="card-preco">${textoPreco(p)}</span>
          </span>
        </button>
      </li>`;
    }).join('');
  }

  $('#grade').addEventListener('click', e => {
    const c = e.target.closest('.card'); if (c) abrir(c.dataset.id);
  });

  /* ---------- Popup do produto ---------- */
  const modal = $('#modal');
  let atual = null, fotoIdx = 0, tamIdx = 0, focoAnterior = null;

  function abrir(id, { atualizarEndereco = true } = {}) {
    const p = produtos.find(x => x.id === id);
    if (!p) return;
    atual = p; fotoIdx = 0; tamIdx = 0;
    focoAnterior = document.activeElement;

    const fotos = p.imagens?.length ? p.imagens : [];
    $('#m-trilho').innerHTML = fotos.length
      ? fotos.map((f, i) => `<img src="${esc(img(f))}" alt="${esc(p.nome)}, foto ${i + 1}" draggable="false">`).join('')
      : '<span class="sem-foto">Sem foto</span>';
    $('#m-miniaturas').innerHTML = fotos.length > 1 ? fotos.map((f, i) =>
      `<button role="tab" data-i="${i}" aria-label="Foto ${i + 1}"><img src="${esc(img(f))}" alt=""></button>`).join('') : '';
    $('#m-pontos').innerHTML = fotos.length > 1 ? fotos.map(() => '<i></i>').join('') : '';
    $('#m-ant').hidden = $('#m-prox').hidden = fotos.length < 2;
    modal.classList.toggle('uma-foto', fotos.length < 2);

    const selo = $('#m-selo');
    selo.hidden = !p.selo; selo.textContent = p.selo || '';
    $('#m-marca').textContent = [p.marca, p.categoria].filter(Boolean).join(' · ');
    $('#m-nome').textContent = p.nome;

    const tams = p.tamanhos || [];
    $('#m-opcoes-bloco').hidden = !tams.length;
    $('#m-opcoes').innerHTML = tams.map((t, i) =>
      `<button role="radio" data-i="${i}" aria-checked="${i === 0}">${esc(t.rotulo)}</button>`).join('');

    $('#m-descricao').innerHTML = (p.descricao || '').split(/\n{2,}/).filter(Boolean)
      .map(par => `<p>${esc(par).replace(/\n/g, '<br>')}</p>`).join('') || '<p>Fale comigo para saber mais detalhes.</p>';

    atualizarTamanho();
    irFoto(0, false);

    modal.hidden = false;
    document.body.classList.add('travado');
    requestAnimationFrame(() => modal.classList.add('aberto'));
    $('.modal-caixa').scrollTop = 0;
    $('.modal-fechar').focus({ preventScroll: true });
    if (atualizarEndereco && location.hash !== '#p=' + p.id) history.pushState({ p: p.id }, '', '#p=' + p.id);
  }

  function fechar({ voltar = true } = {}) {
    if (modal.hidden) return;
    modal.classList.remove('aberto');
    document.body.classList.remove('travado');
    setTimeout(() => { modal.hidden = true; }, reduzMovimento ? 0 : 260);
    if (voltar && location.hash.startsWith('#p=')) history.pushState({}, '', location.pathname + location.search);
    focoAnterior?.focus?.({ preventScroll: true });
    atual = null;
  }

  function atualizarTamanho() {
    const p = atual, t = (p.tamanhos || [])[tamIdx];
    const valor = typeof t?.preco === 'number' ? t.preco : p.preco;
    $('#m-preco').textContent = typeof valor === 'number' ? preco(valor) : 'Consulte o preço';
    const mostraAntigo = p.precoAntigo && valor === p.preco && p.precoAntigo > valor;
    $('#m-antigo').textContent = mostraAntigo ? preco(p.precoAntigo) : '';
    $('#m-desconto').textContent = mostraAntigo ? `-${Math.round((1 - valor / p.precoAntigo) * 100)}%` : '';
    $('#m-desconto').hidden = !mostraAntigo;
    $('#m-tam-sel').textContent = t?.rotulo || '';
    $('#m-opcoes').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-checked', i === tamIdx));

    const nome = dados.config?.nome || 'Georgia';
    const linhas = [
      `Olá, ${nome}! Tenho interesse neste produto:`,
      ``,
      `*${p.nome}*${t?.rotulo ? ` (${t.rotulo})` : ''}`,
      [p.marca, typeof valor === 'number' ? preco(valor) : ''].filter(Boolean).join(' · '),
      ``,
      location.origin + location.pathname + '#p=' + p.id,
    ];
    $('#m-zap').href = linkZap(dados.config?.whatsapp, linhas.join('\n'));
  }

  $('#m-opcoes').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    tamIdx = +b.dataset.i; atualizarTamanho();
  });
  $('#m-opcoes').addEventListener('keydown', e => {
    const n = (atual?.tamanhos || []).length; if (!n) return;
    if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      tamIdx = (tamIdx + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + n) % n;
      atualizarTamanho();
      $('#m-opcoes').children[tamIdx].focus();
    }
  });

  function irFoto(i, animar = true) {
    const total = atual?.imagens?.length || 0;
    if (!total) return;
    fotoIdx = (i + total) % total;
    const trilho = $('#m-trilho');
    trilho.style.transition = animar && !reduzMovimento ? '' : 'none';
    trilho.style.transform = `translateX(-${fotoIdx * 100}%)`;
    $('#m-miniaturas').querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-selected', k === fotoIdx));
    $('#m-pontos').querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === fotoIdx));
  }

  $('#m-miniaturas').addEventListener('click', e => {
    const b = e.target.closest('button'); if (b) irFoto(+b.dataset.i);
  });
  $('#m-miniaturas').addEventListener('mouseover', e => {
    const b = e.target.closest('button'); if (b && matchMedia('(hover:hover)').matches) irFoto(+b.dataset.i);
  });
  $('#m-ant').addEventListener('click', () => irFoto(fotoIdx - 1));
  $('#m-prox').addEventListener('click', () => irFoto(fotoIdx + 1));

  // Arrastar fotos no celular
  (() => {
    const area = $('#m-foto');
    let x0 = null, y0 = null, dx = 0;
    area.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; }, { passive: true });
    area.addEventListener('touchmove', e => {
      if (x0 == null) return;
      dx = e.touches[0].clientX - x0;
      if (Math.abs(dx) < Math.abs(e.touches[0].clientY - y0)) return;
      const t = $('#m-trilho');
      t.style.transition = 'none';
      t.style.transform = `translateX(calc(-${fotoIdx * 100}% + ${dx}px))`;
    }, { passive: true });
    area.addEventListener('touchend', () => {
      if (x0 == null) return;
      if (Math.abs(dx) > 50) irFoto(fotoIdx + (dx < 0 ? 1 : -1)); else irFoto(fotoIdx);
      x0 = null;
    });
  })();

  modal.addEventListener('click', e => { if (e.target.closest('[data-fechar]')) fechar(); });
  document.addEventListener('keydown', e => {
    if (modal.hidden) return;
    if (e.key === 'Escape') fechar();
    if (e.target.closest('#m-opcoes')) return;
    if (e.key === 'ArrowLeft') irFoto(fotoIdx - 1);
    if (e.key === 'ArrowRight') irFoto(fotoIdx + 1);
    if (e.key === 'Tab') prenderFoco(e);
  });

  function prenderFoco(e) {
    const focaveis = [...modal.querySelectorAll('button:not([hidden]), a[href]')].filter(el => el.offsetParent !== null);
    if (!focaveis.length) return;
    const primeiro = focaveis[0], ultimo = focaveis[focaveis.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  }

  $('#m-compartilhar').addEventListener('click', async () => {
    if (!atual) return;
    const url = location.origin + location.pathname + '#p=' + atual.id;
    if (navigator.share) {
      try { await navigator.share({ title: atual.nome, text: `${atual.nome} no catálogo da Georgia`, url }); } catch (_) {}
      return;
    }
    try { await navigator.clipboard.writeText(url); avisar('Link copiado'); }
    catch (_) { prompt('Copie o link do produto:', url); }
  });

  function abrirPeloEndereco() {
    const m = location.hash.match(/^#p=(.+)$/);
    if (m) abrir(decodeURIComponent(m[1]), { atualizarEndereco: false });
    else fechar({ voltar: false });
  }
  window.addEventListener('popstate', abrirPeloEndereco);

  let tAviso;
  function avisar(t) {
    const a = $('#aviso'); a.textContent = t; a.hidden = false;
    clearTimeout(tAviso); tAviso = setTimeout(() => { a.hidden = true; }, 2200);
  }

  // Cabeçalho ganha fundo ao rolar
  const topo = $('.topo');
  addEventListener('scroll', () => topo.classList.toggle('rolado', scrollY > 10), { passive: true });

  carregar();
})();
