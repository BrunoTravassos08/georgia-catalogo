(() => {
  const { preco, esc, img, linkZap, semAcento, precoBase, slug } = window.Comum;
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
    const b = c.banner;
    if (b && b.ativo !== false && b.titulo) {
      $('#banner').hidden = false;
      $('#banner-titulo').textContent = b.titulo;
      $('#banner-texto').textContent = b.texto || '';
      $('#banner-botao').textContent = b.botao || 'Falar comigo';
      $('#banner-botao').href = zapGeral(`Olá, ${c.nome || 'Georgia'}! Vi no site: "${b.titulo}". Pode me ajudar?`);
    }
    const info = [c.cidade, c.whatsappExibicao].filter(Boolean).join(' · ');
    if (info) $('#rodape-info').textContent = 'Revendedora Natura, O Boticário e Avon · ' + info;
  }

  /* ---------- Vitrine do topo (produtos em destaque) ---------- */
  function montarVitrine() {
    // Ordem escolhida no admin: [esquerda, meio (Top 1), direita]
    const comFoto = produtos.filter(p => p.imagens?.length);
    const escolhidos = (dados.config?.vitrine || []).map(id => comFoto.find(p => p.id === id)).filter(Boolean);
    const reserva = [...comFoto.filter(p => p.destaque), ...comFoto].filter(p => !escolhidos.includes(p));
    const lista = [...escolhidos];
    while (lista.length < 3 && reserva.length) { const p = reserva.shift(); if (!lista.includes(p)) lista.push(p); }
    if (!dados.config?.vitrine?.length && lista.length === 3) lista.splice(0, 2, lista[1], lista[0]); // sem escolha: o 1º destaque vai para o meio
    const semDestaques = !lista.length;
    $('#vitrine').hidden = semDestaques;
    document.querySelector('.vitrine-titulo').hidden = semDestaques;
    document.querySelector('.hero').classList.toggle('sem-vitrine', semDestaques);
    $('#vitrine').innerHTML = lista.slice(0, 3).map((p, i) => {
      const valor = precoBase(p);
      return `
      <button class="vitrine-item v${i}${i === 1 ? ' top1' : ''}" data-id="${esc(p.id)}" aria-label="Ver ${esc(p.nome)}">
        ${i === 1 ? '<span class="selo-top">Top 1</span>' : ''}
        <img src="${esc(img(p.imagens[0]))}" alt="" loading="eager">
        <span class="vitrine-legenda"><em>${esc(p.marca)}</em>${esc(p.nome)}${i === 1 && valor != null ? `<b>${preco(valor)}</b>` : ''}</span>
      </button>`;
    }).join('');
    $('#vitrine').querySelectorAll('button').forEach(b => b.addEventListener('click', () => abrir(b.dataset.id)));
  }

  /* ---------- Filtros ---------- */
  const logo = m => dados.logosMarcas?.[m];

  function montarFiltros() {
    const marcasUsadas = (dados.marcas || []).filter(m => produtos.some(p => p.marca === m));
    $('#filtro-marcas').innerHTML = ['', ...marcasUsadas].map(m =>
      `<button type="button" data-marca="${esc(m)}" aria-pressed="${filtro.marca === m}">${m && logo(m) ? `<img src="${esc(img(logo(m)))}" alt="">` : ''}${m ? esc(m) : 'Todas as marcas'}</button>`).join('');

    $('#hero-marcas').innerHTML = marcasUsadas.filter(logo).map(m =>
      `<button type="button" data-marca="${esc(m)}" title="Ver produtos ${esc(m)}"><img src="${esc(img(logo(m)))}" alt="${esc(m)}"></button>`).join('');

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
  $('#hero-marcas').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    filtro.marca = b.dataset.marca;
    $('#filtro-marcas').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.marca === filtro.marca));
    renderizar();
    $('#catalogo').scrollIntoView({ behavior: reduzMovimento ? 'auto' : 'smooth' });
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
    // Esgotados vão para o fim, mantendo a ordem escolhida
    return lista.slice().sort(ord).sort((a, b) => esgotado(a) - esgotado(b));
  }

  /* Estoque: só controla quando a Georgia preencheu o número */
  const temEstoque = p => typeof p.estoque === 'number';
  const esgotado = p => temEstoque(p) && p.estoque <= 0;
  const unidades = n => n === 1 ? '1 unidade disponível' : `${n} unidades disponíveis`;

  function textoPreco(p) {
    const precos = [p.preco, ...(p.tamanhos || []).map(t => t.preco)].filter(v => typeof v === 'number');
    const distintos = new Set(precos);
    const base = precoBase(p);
    if (base == null) return '<span class="preco-atual">Consulte</span>';
    const aPartir = distintos.size > 1 ? '<small>a partir de</small> ' : '';
    const antigo = p.precoAntigo && distintos.size <= 1 ? ` <s>${preco(p.precoAntigo)}</s>` : '';
    return `<span class="preco-atual">${aPartir}${preco(base)}</span>${antigo}`;
  }

  /* Paginação: 4 fileiras por página (a quantidade por fileira depende da tela) */
  const FILEIRAS = 4;
  let pagina = 1;
  function colunas() {
    const c = getComputedStyle($('#grade')).gridTemplateColumns.split(' ').filter(Boolean).length;
    return Math.max(1, c || 4);
  }

  function renderizar(novaPagina = 1) {
    const lista = filtrar();
    const n = lista.length;
    const porPagina = colunas() * FILEIRAS;
    const total = Math.max(1, Math.ceil(n / porPagina));
    pagina = Math.min(Math.max(1, novaPagina), total);
    const inicio = (pagina - 1) * porPagina;
    $('#contagem').textContent = n === 1 ? '1 produto' : `${n} produtos`;
    $('#vazio').hidden = n > 0;
    const catalogoVazio = !produtos.length;
    $('#vazio p').textContent = catalogoVazio ? 'Os produtos estão chegando. Enquanto isso, me chame no WhatsApp e eu te conto o que tenho.' : 'Nenhum produto encontrado com esses filtros.';
    $('#limpar').hidden = catalogoVazio;
    $('#vazio-zap').hidden = !catalogoVazio;
    $('#filtros').hidden = catalogoVazio;
    renderPaginacao(total);
    $('#grade').innerHTML = lista.slice(inicio, inicio + porPagina).map(p => {
      const capa = p.imagens?.[0];
      const tam = (p.tamanhos || []).map(t => t.rotulo).filter(Boolean);
      return `
      <li>
        <button class="card ${esgotado(p) ? 'esgotado' : ''}" data-id="${esc(p.id)}">
          <span class="card-foto">
            ${capa ? `<img src="${esc(img(capa))}" alt="" loading="lazy">` : '<span class="sem-foto">Sem foto</span>'}
            ${esgotado(p) ? '<span class="selo selo-esgotado">Esgotado</span>' : p.selo ? `<span class="selo">${esc(p.selo)}</span>` : ''}
          </span>
          <span class="card-info">
            <span class="card-marca">${logo(p.marca) ? `<img src="${esc(img(logo(p.marca)))}" alt="">` : ''}${esc(p.marca)}</span>
            <span class="card-nome">${esc(p.nome)}</span>
            ${tam.length ? `<span class="card-tam">${tam.map(esc).join(' / ')}</span>` : ''}
            <span class="card-preco">${textoPreco(p)}</span>
            ${temEstoque(p) && !esgotado(p) ? `<span class="card-estoque ${p.estoque <= 3 ? 'pouco' : ''}">${p.estoque === 1 ? 'Última unidade' : p.estoque + ' disponíveis'}</span>` : ''}
          </span>
        </button>
      </li>`;
    }).join('');
    window.Efeitos?.cards($('#grade'));
  }

  function renderPaginacao(total) {
    const nav = $('#paginacao');
    nav.hidden = total < 2;
    if (total < 2) { nav.innerHTML = ''; return; }
    const seta = (dir, alvo, rotulo) =>
      `<button type="button" class="pag-seta" data-pag="${alvo}" aria-label="${rotulo}" ${alvo < 1 || alvo > total ? 'disabled' : ''}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${dir === 'esq' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'}"/></svg></button>`;
    nav.innerHTML = seta('esq', pagina - 1, 'Página anterior') +
      '<span class="pag-pontos">' + Array.from({ length: total }, (_, i) =>
        `<button type="button" class="pag-ponto" data-pag="${i + 1}" aria-label="Página ${i + 1}" ${i + 1 === pagina ? 'aria-current="page"' : ''}>${i + 1}</button>`).join('') + '</span>' +
      seta('dir', pagina + 1, 'Próxima página') +
      `<span class="pag-texto">Página ${pagina} de ${total}</span>`;
  }

  $('#paginacao').addEventListener('click', e => {
    const b = e.target.closest('[data-pag]'); if (!b || b.disabled) return;
    renderizar(+b.dataset.pag);
    $('#catalogo').scrollIntoView({ behavior: reduzMovimento ? 'auto' : 'smooth' });
  });
  // Ao mudar o tamanho da tela, a quantidade por fileira muda
  let ultimaCol = 0, tRes;
  addEventListener('resize', () => {
    clearTimeout(tRes);
    tRes = setTimeout(() => { const c = colunas(); if (c !== ultimaCol) { ultimaCol = c; renderizar(pagina); } }, 200);
  });

  // Fotos muito mais altas ou mais largas que o card aparecem inteiras, sem corte
  $('#grade').addEventListener('load', e => {
    const im = e.target;
    if (im.tagName !== 'IMG' || !im.naturalWidth) return;
    const r = im.naturalWidth / im.naturalHeight;
    im.classList.toggle('inteira', r < 0.65 || r > 1.2);
  }, true);

  $('#grade').addEventListener('click', e => {
    const c = e.target.closest('.card'); if (c) abrir(c.dataset.id);
  });

  /* ---------- Popup do produto ---------- */
  const modal = $('#modal');
  let atual = null, fotoIdx = 0, tamIdx = 0, qtd = 1, focoAnterior = null;

  function abrir(id, { atualizarEndereco = true } = {}) {
    const p = produtos.find(x => x.id === id);
    if (!p) return;
    atual = p; fotoIdx = 0; tamIdx = 0; qtd = 1; $('#m-qtd').value = 1;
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
    const seloTexto = esgotado(p) ? 'Esgotado' : p.selo;
    selo.hidden = !seloTexto; selo.textContent = seloTexto || '';
    selo.classList.toggle('selo-esgotado', esgotado(p));
    const est = $('#m-estoque');
    est.hidden = !temEstoque(p);
    est.textContent = esgotado(p) ? 'Esgotado no momento. Me chame que eu aviso quando chegar.' : temEstoque(p) ? unidades(p.estoque) : '';
    est.classList.toggle('pouco', temEstoque(p) && p.estoque <= 3);
    est.classList.toggle('zerado', esgotado(p));
    $('.d-qtd').hidden = esgotado(p);
    $('.zap-longo').textContent = esgotado(p) ? 'Avisar quando chegar' : 'Pedir pelo WhatsApp';
    $('.zap-curto').textContent = esgotado(p) ? 'Avisar' : 'Pedir';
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

    const temPreco = typeof valor === 'number';
    $('#m-bp-preco').textContent = temPreco ? preco(valor * qtd) : 'Consulte';
    $('#m-bp-info').textContent = [qtd > 1 ? `${qtd} unidades` : '1 unidade', t?.rotulo].filter(Boolean).join(' · ');
    $('#m-menos').disabled = qtd <= 1;
    $('#m-mais').disabled = qtd >= maxQtd();
    $('#m-total').hidden = !(qtd > 1 && temPreco);
    $('#m-total').textContent = temPreco ? `Total: ${preco(valor * qtd)} (${qtd} × ${preco(valor)})` : '';

    const nome = dados.config?.nome || 'Georgia';
    if (esgotado(p)) {
      $('#m-bp-info').textContent = 'Esgotado';
      $('#m-zap').href = linkZap(dados.config?.whatsapp, `Olá, ${nome}! Vi que o *${p.nome}*${t?.rotulo ? ` (${t.rotulo})` : ''} está esgotado. Pode me avisar quando chegar?\n\n${location.origin + location.pathname}#p=${p.id}`);
      return;
    }
    const linhas = [
      `Olá, ${nome}! Tenho interesse neste produto:`,
      ``,
      `*${p.nome}*${t?.rotulo ? ` (${t.rotulo})` : ''}`,
      `Marca: ${p.marca}`,
      `Quantidade: ${qtd}`,
      temPreco ? (qtd > 1 ? `Valor: ${preco(valor)} cada, total ${preco(valor * qtd)}` : `Valor: ${preco(valor)}`) : '',
      ``,
      location.origin + location.pathname + '#p=' + p.id,
    ];
    $('#m-zap').href = linkZap(dados.config?.whatsapp, linhas.filter((l, i) => l !== '' || linhas[i - 1] !== '').join('\n'));
  }

  const maxQtd = () => atual && temEstoque(atual) ? Math.max(1, Math.min(99, atual.estoque)) : 99;
  function mudarQtd(n) {
    qtd = Math.min(maxQtd(), Math.max(1, Math.round(+n) || 1));
    $('#m-qtd').value = qtd;
    atualizarTamanho();
  }
  $('#m-menos').addEventListener('click', () => mudarQtd(qtd - 1));
  $('#m-mais').addEventListener('click', () => mudarQtd(qtd + 1));
  $('#m-qtd').addEventListener('change', e => mudarQtd(e.target.value));
  $('#m-qtd').addEventListener('focus', e => e.target.select());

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
    if (e.target.closest('#m-opcoes, #m-qtd')) return;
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

  /* ---------- Celular: barra inferior e gesto de fechar ---------- */
  const tabs = document.querySelectorAll('.tabbar .tab[data-tab]');
  function marcarTab(nome) { tabs.forEach(t => t.toggleAttribute('aria-current', t.dataset.tab === nome)); }
  document.querySelector('.tabbar').addEventListener('click', e => {
    const t = e.target.closest('.tab[data-tab]'); if (!t) return;
    const nome = t.dataset.tab;
    if (nome === 'inicio') { e.preventDefault(); scrollTo({ top: 0, behavior: reduzMovimento ? 'auto' : 'smooth' }); }
    if (nome === 'buscar' && $('#busca')) {
      $('#catalogo').scrollIntoView({ behavior: reduzMovimento ? 'auto' : 'smooth' });
      setTimeout(() => $('#busca').focus({ preventScroll: true }), reduzMovimento ? 0 : 450);
    }
    marcarTab(nome);
  });
  // Marca a aba conforme a parte da página que está na tela
  addEventListener('scroll', () => {
    if (document.activeElement === $('#busca')) return;
    const y = innerHeight * 0.4;
    const como = document.querySelector('.como').getBoundingClientRect().top;
    const cat = $('#catalogo').getBoundingClientRect().top;
    marcarTab(como < y ? 'como' : cat < y ? 'catalogo' : 'inicio');
  }, { passive: true });
  $('#busca').addEventListener('focus', () => marcarTab('buscar'));

  // Arrastar o produto para baixo fecha (celular)
  (() => {
    const caixa = $('.modal-caixa');
    let y0 = null, dy = 0, arrastando = false;
    caixa.addEventListener('touchstart', e => {
      if (!matchMedia('(max-width: 720px)').matches || caixa.scrollTop > 0) { y0 = null; return; }
      if (e.target.closest('#m-foto') && !e.target.closest('.alca')) {
        // na foto, só arrasta se o gesto for claramente vertical (decidido no move)
      }
      y0 = e.touches[0].clientY; dy = 0; arrastando = false;
      caixa._x0 = e.touches[0].clientX;
    }, { passive: true });
    caixa.addEventListener('touchmove', e => {
      if (y0 == null) return;
      dy = e.touches[0].clientY - y0;
      const dx = Math.abs(e.touches[0].clientX - caixa._x0);
      if (!arrastando && (dy < 8 || dx > dy)) return;
      arrastando = true;
      caixa.style.transition = 'none';
      caixa.style.transform = `translateY(${Math.max(0, dy)}px)`;
    }, { passive: true });
    caixa.addEventListener('touchend', () => {
      if (y0 == null) return;
      caixa.style.transition = '';
      if (arrastando && dy > 110) { caixa.style.transform = ''; fechar(); }
      else caixa.style.transform = '';
      y0 = null; arrastando = false;
    });
  })();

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
