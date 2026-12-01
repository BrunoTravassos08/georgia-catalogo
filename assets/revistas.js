(() => {
  const { esc, img, linkZap, slug } = window.Comum;
  const $ = s => document.querySelector(s);
  let dados = {}, revistas = [], marca = '';

  function tamanhoArquivo(bytes) {
    if (!bytes) return '';
    if (bytes < 1048576) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    return (bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1).replace('.', ',') + ' MB';
  }

  function aplicarConfig() {
    const c = dados.config || {};
    const nome = c.nome || 'Georgia';
    document.querySelectorAll('[data-zap]').forEach(a => {
      const texto = a.dataset.zapTexto === 'revista'
        ? `Olá, ${nome}! Vi o site e queria receber a revista deste ciclo.`
        : `Olá, ${nome}! Vi suas revistas no site e quero fazer um pedido.`;
      a.href = linkZap(c.whatsapp, texto);
    });
    const info = [c.cidade, c.whatsappExibicao].filter(Boolean).join(' · ');
    const ig = (c.instagram || '').replace(/^@/, '').trim();
    if (ig) { const a = $('#rodape-insta'); a.hidden = false; a.href = 'https://instagram.com/' + encodeURIComponent(ig); a.querySelector('span').textContent = '@' + ig; }
    if (info) $('#rodape-info').textContent = 'Revendedora Natura, O Boticário e Avon · ' + info;
  }

  function montarMarcas() {
    const usadas = (dados.marcas || []).filter(m => revistas.some(r => r.marca === m));
    if (usadas.length < 2) return;
    const logo = m => dados.logosMarcas?.[m];
    $('#revistas-marcas').hidden = false;
    $('#revistas-marcas').innerHTML = ['', ...usadas].map(m =>
      `<button type="button" data-marca="${esc(m)}" aria-pressed="${m === marca}">${m && logo(m) ? `<img src="${esc(img(logo(m)))}" alt="">` : ''}${m ? esc(m) : 'Todas'}</button>`
    ).join('');
  }
  $('#revistas-marcas').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    marca = b.dataset.marca;
    $('#revistas-marcas').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    renderizar();
  });

  function renderizar() {
    const logo = m => dados.logosMarcas?.[m];
    const lista = revistas.filter(r => !marca || r.marca === marca);
    $('#revistas-vazio').hidden = revistas.length > 0;
    $('#revistas-lista').innerHTML = lista.map(r => {
      const pdf = esc(img(r.arquivo));
      const capa = r.capa
        ? `<img src="${esc(img(r.capa))}" alt="" loading="lazy">`
        : `<span class="revista-sem-capa">${esc(r.marca || 'Revista')}</span>`;
      return `<li class="revista">
        <a class="revista-capa" href="${pdf}" target="_blank" rel="noopener" aria-label="Ver ${esc(r.titulo)}">${capa}</a>
        <div class="revista-info">
          ${r.marca ? `<span class="card-marca">${logo(r.marca) ? `<img src="${esc(img(logo(r.marca)))}" alt="">` : ''}${esc(r.marca)}</span>` : ''}
          <h2>${esc(r.titulo)}</h2>
          <span class="revista-meta">PDF${r.tamanho ? ' · ' + tamanhoArquivo(r.tamanho) : ''}</span>
        </div>
        <div class="revista-botoes">
          <a class="btn btn-primario" href="${pdf}" target="_blank" rel="noopener">Ver revista</a>
          <a class="btn btn-contorno" href="${pdf}" download="${esc((slug(r.titulo) || 'revista') + '.pdf')}">Baixar</a>
        </div>
      </li>`;
    }).join('');
  }

  async function carregar() {
    try {
      const r = await fetch('produtos.json?v=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      dados = await r.json();
    } catch (e) {
      $('#revistas-lista').innerHTML = '<li class="erro">Não foi possível carregar as revistas agora. Atualize a página em instantes.</li>';
      return;
    }
    revistas = (dados.revistas || []).filter(r => r.ativo !== false && r.arquivo);
    aplicarConfig();
    montarMarcas();
    renderizar();
  }

  const topo = $('.topo');
  addEventListener('scroll', () => topo.classList.toggle('rolado', scrollY > 10), { passive: true });
  carregar();
  window.Comum.marcarSacola();
})();
