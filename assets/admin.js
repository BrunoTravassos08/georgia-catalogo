(() => {
  const { preco, esc, img, slug, semAcento } = window.Comum;
  const $ = s => document.querySelector(s);
  const BASE = '../';
  const ARQ = 'produtos.json';
  const CHAVE = 'georgia-admin';
  const ARQ_PEDIDOS = 'pedidos.dat';

  /* ===================== Acesso ao GitHub ===================== */
  // Os produtos ficam em produtos.json no próprio repositório do site.
  // Cada alteração vira um commit; o GitHub Pages publica em ~1 minuto.
  const gh = {
    token: '', dono: '', repo: '', ramo: 'main',
    demo: new URLSearchParams(location.search).has('demo'),

    async api(caminho, opts = {}) {
      const r = await fetch(`https://api.github.com/repos/${this.dono}/${this.repo}${caminho}`, {
        ...opts,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + this.token,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        },
        cache: 'no-store',
      });
      if (!r.ok) {
        let msg = '';
        try { msg = (await r.json()).message; } catch (_) {}
        const e = new Error(msg || 'Erro ' + r.status);
        e.status = r.status;
        throw e;
      }
      return r.status === 204 ? null : r.json();
    },

    async entrar() {
      if (this.demo) return;
      const info = await this.api('');
      if (!info.permissions?.push) {
        const e = new Error('Essa chave não tem permissão para alterar o site.');
        e.status = 403; throw e;
      }
      this.ramo = info.default_branch || 'main';
    },

    async ler() {
      if (this.demo) {
        const salvo = localStorage.getItem(CHAVE + '-demo');
        if (salvo) return JSON.parse(salvo);
        return (await fetch(BASE + ARQ, { cache: 'no-store' })).json();
      }
      try {
        const c = await this.api(`/contents/${ARQ}?ref=${encodeURIComponent(this.ramo)}`);
        if (c.content) return JSON.parse(deBase64(c.content));
        // Arquivo grande (mais de 1 MB): busca pelo blob
        const b = await this.api(`/git/blobs/${c.sha}`);
        return JSON.parse(deBase64(b.content));
      } catch (e) {
        if (e.status === 404) return { config: {}, marcas: [], categorias: [], produtos: [] };
        throw e;
      }
    },

    // Lê um arquivo de texto do repositório (null se não existir)
    async lerTexto(caminho) {
      if (this.demo) return localStorage.getItem(CHAVE + '-demo-pedidos');
      try {
        const c = await this.api(`/contents/${caminho}?ref=${encodeURIComponent(this.ramo)}`);
        if (c.content) return deBase64(c.content);
        const b = await this.api(`/git/blobs/${c.sha}`);
        return deBase64(b.content);
      } catch (e) {
        if (e.status === 404) return null;
        throw e;
      }
    },

    // arquivos: [{ caminho, base64 }] ; remover: [caminho]
    async commit(mensagem, arquivos, remover = []) {
      if (this.demo) {
        const json = arquivos.find(a => a.caminho === ARQ);
        if (json) localStorage.setItem(CHAVE + '-demo', deBase64(json.base64));
        const ped = arquivos.find(a => a.caminho === ARQ_PEDIDOS);
        if (ped) localStorage.setItem(CHAVE + '-demo-pedidos', deBase64(ped.base64));
        await new Promise(r => setTimeout(r, 500));
        return;
      }
      const ref = await this.api(`/git/ref/heads/${encodeURIComponent(this.ramo)}`);
      const ultimo = await this.api(`/git/commits/${ref.object.sha}`);
      const arvore = [];
      for (const a of arquivos) {
        const blob = await this.api('/git/blobs', { method: 'POST', body: JSON.stringify({ content: a.base64, encoding: 'base64' }) });
        arvore.push({ path: a.caminho, mode: '100644', type: 'blob', sha: blob.sha });
      }
      // Só remove arquivos que realmente existem
      if (remover.length) {
        const atual = await this.api(`/git/trees/${ultimo.tree.sha}?recursive=1`);
        const existentes = new Set(atual.tree.map(t => t.path));
        remover.filter(c => existentes.has(c)).forEach(c => arvore.push({ path: c, mode: '100644', type: 'blob', sha: null }));
      }
      const nova = await this.api('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: ultimo.tree.sha, tree: arvore }) });
      const commit = await this.api('/git/commits', { method: 'POST', body: JSON.stringify({ message: mensagem, tree: nova.sha, parents: [ultimo.sha] }) });
      await this.api(`/git/refs/heads/${encodeURIComponent(this.ramo)}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
    },
  };

  function paraBase64(texto) {
    const bytes = new TextEncoder().encode(texto);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function deBase64(b64) {
    const bin = atob(b64.replace(/\s/g, ''));
    return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  }

  /* ===================== Estado ===================== */
  let dados = { config: {}, marcas: [], categorias: [], produtos: [] };
  const previas = {};     // caminho -> dataURL (fotos novas, até o site publicar)
  let fila = Promise.resolve();

  function salvar(mensagem, { fotos = [], remover = [] } = {}) {
    const tarefa = fila.then(async () => {
      status('Salvando…', 'salvando');
      const json = JSON.stringify(dados, null, 2) + '\n';
      const arquivos = [...fotos, { caminho: ARQ, base64: paraBase64(json) }];
      await gh.commit(mensagem, arquivos, remover);
      status('Salvo. Aparece no site em cerca de 1 minuto.', 'ok');
    });
    fila = tarefa.catch(() => {});
    return tarefa.catch(e => {
      console.error(e);
      status('Não foi salvo', 'erro');
      avisar(mensagemErro(e), true);
      throw e;
    });
  }

  function mensagemErro(e) {
    if (e.status === 401) return 'A chave de acesso expirou ou está errada. Saia e entre de novo.';
    if (e.status === 403) return 'Essa chave não tem permissão para alterar o site.';
    if (e.status === 409 || e.status === 422) return 'Outra alteração foi feita ao mesmo tempo. Recarregue a página e tente de novo.';
    if (!navigator.onLine) return 'Sem internet. Verifique a conexão e tente de novo.';
    return 'Não foi possível salvar: ' + e.message;
  }

  function status(t, tipo) {
    const s = $('#status');
    s.textContent = t; s.dataset.tipo = tipo || '';
  }

  let tAviso;
  function avisar(t, erro = false) {
    const a = $('#aviso');
    a.textContent = t; a.classList.toggle('erro', erro); a.hidden = false;
    clearTimeout(tAviso); tAviso = setTimeout(() => { a.hidden = true; }, erro ? 6000 : 2600);
  }

  const foto = c => previas[c] || img(c, BASE);

  /* ===================== Entrada ===================== */
  function repoPadrao() {
    // Em usuario.github.io/repositorio/admin/ descobre sozinho
    const host = location.hostname;
    if (host.endsWith('.github.io')) {
      const dono = host.replace('.github.io', '');
      const partes = location.pathname.split('/').filter(Boolean);
      const repo = partes.length > 1 ? partes[0] : host;
      return { dono, repo };
    }
    return { dono: 'BrunoTravassos08', repo: 'georgia-catalogo' };
  }

  function lerSessao() {
    try { return JSON.parse(localStorage.getItem(CHAVE) || sessionStorage.getItem(CHAVE) || 'null'); } catch (_) { return null; }
  }
  function guardarSessao(s, lembrar) {
    try {
      localStorage.removeItem(CHAVE); sessionStorage.removeItem(CHAVE);
      if (s) (lembrar ? localStorage : sessionStorage).setItem(CHAVE, JSON.stringify(s));
    } catch (_) {}
  }

  async function iniciar() {
    const padrao = repoPadrao();
    const s = lerSessao();
    $('#repo-dono').value = s?.dono || padrao.dono;
    $('#repo-nome').value = s?.repo || padrao.repo;

    if (gh.demo) { await abrirPainel(); return; }
    if (s?.token) {
      Object.assign(gh, { token: s.token, dono: s.dono, repo: s.repo });
      try { await gh.entrar(); await abrirPainel(); return; }
      catch (e) { guardarSessao(null); mostrarErroEntrada(e); }
    }
    $('#tela-entrada').hidden = false;
    $('#token').focus();
  }

  function mostrarErroEntrada(e) {
    const el = $('#erro-entrada');
    el.textContent = e.status === 401 ? 'Chave de acesso inválida ou expirada.'
      : e.status === 404 ? 'Repositório não encontrado, ou a chave não tem acesso a ele.'
      : e.status === 403 ? e.message
      : 'Não foi possível entrar: ' + e.message;
    el.hidden = false;
  }

  $('#form-entrada').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = $('#btn-entrar');
    btn.disabled = true; btn.textContent = 'Entrando…';
    $('#erro-entrada').hidden = true;
    Object.assign(gh, { token: $('#token').value.trim(), dono: $('#repo-dono').value.trim(), repo: $('#repo-nome').value.trim() });
    try {
      await gh.entrar();
      guardarSessao({ token: gh.token, dono: gh.dono, repo: gh.repo }, $('#lembrar').checked);
      $('#tela-entrada').hidden = true;
      await abrirPainel();
    } catch (err) {
      mostrarErroEntrada(err);
    } finally {
      btn.disabled = false; btn.textContent = 'Entrar';
    }
  });

  $('#sair').addEventListener('click', () => {
    guardarSessao(null);
    location.reload();
  });

  async function abrirPainel() {
    $('#tela-painel').hidden = false;
    status('Carregando…');
    try {
      dados = await gh.ler();
    } catch (e) {
      status('Erro ao carregar', 'erro');
      avisar('Não foi possível carregar os produtos: ' + e.message, true);
      return;
    }
    dados.config ||= {}; dados.marcas ||= []; dados.categorias ||= []; dados.produtos ||= []; dados.revistas ||= [];
    status(gh.demo ? 'Modo de teste: nada é publicado' : '');
    renderLista(); renderListas(); preencherConfig(); preencherTopo(); renderRevistas();
  }

  /* ===================== Abas ===================== */
  document.querySelector('.abas').addEventListener('click', e => {
    const b = e.target.closest('[data-aba]'); if (!b) return;
    document.querySelectorAll('.abas button').forEach(x => x.setAttribute('aria-selected', x === b));
    document.querySelectorAll('.aba').forEach(s => { s.hidden = s.id !== 'aba-' + b.dataset.aba; });
    if (b.dataset.aba === 'revistas') renderRevistas();
    if (b.dataset.aba === 'pedidos') abrirPedidos();
  });

  /* ===================== Lista de produtos ===================== */
  $('#busca').addEventListener('input', renderLista);
  $('#filtro-status').addEventListener('change', renderLista);

  const selecionados = new Set();
  let visiveis = [];
  function renderLista() {
    if (document.getElementById('v0')) preencherTopo();
    const termo = semAcento($('#busca').value.trim());
    const st = $('#filtro-status').value;
    const todos = dados.produtos;
    const lista = todos.filter(p =>
      (!termo || semAcento(`${p.nome} ${p.marca} ${p.categoria}`).includes(termo)) &&
      (!st || (st === 'promo' ? (p.precoAntigo > p.preco || !!p.selo) : (st === 'ativo') === (p.ativo !== false))));
    const ativos = todos.filter(p => p.ativo !== false).length;
    const zerados = todos.filter(p => p.estoque === 0).length;
    $('#resumo').textContent = `${todos.length} produtos cadastrados, ${ativos} ativos no site${zerados ? `, ${zerados} esgotado${zerados > 1 ? 's' : ''}` : ''}.`;

    $('#lista').innerHTML = lista.length ? lista.map(p => `
      <li class="item ${p.ativo === false ? 'inativo' : ''} ${selecionados.has(p.id) ? 'selecionado' : ''}" data-id="${esc(p.id)}">
        <label class="item-sel"><input type="checkbox" data-sel ${selecionados.has(p.id) ? 'checked' : ''} aria-label="Selecionar ${esc(p.nome)}"></label>
        <button class="item-abrir" data-editar>
          <span class="item-foto">${p.imagens?.[0] ? `<img src="${esc(foto(p.imagens[0]))}" alt="" loading="lazy">` : ''}</span>
          <span class="item-texto">
            <strong>${esc(p.nome)}</strong>
            <span>${esc([p.marca, p.categoria].filter(Boolean).join(' · '))}</span>
            <span class="item-preco">${p.precoAntigo > p.preco ? `<s>${preco(p.precoAntigo)}</s> ` : ''}${preco(p.preco)}${(p.tamanhos || []).length ? ' · ' + p.tamanhos.map(t => esc(t.rotulo)).join(', ') : ''}${p.selo ? ` <em class="item-selo">${esc(p.selo)}</em>` : ''}</span>
          </span>
        </button>
        <div class="estoque-ctrl ${p.estoque === 0 ? 'zerado' : ''}" role="group" aria-label="Estoque de ${esc(p.nome)}" title="Unidades em estoque">
          <button type="button" data-passo="-1" aria-label="Diminuir estoque" ${p.estoque == null || p.estoque <= 0 ? 'disabled' : ''}>−</button>
          <input data-estoque inputmode="numeric" pattern="[0-9]*" placeholder="–" value="${p.estoque ?? ''}" aria-label="Unidades em estoque">
          <button type="button" data-passo="1" aria-label="Aumentar estoque">+</button>
        </div>
        <label class="interruptor" title="${p.ativo === false ? 'Inativo' : 'Ativo'}">
          <input type="checkbox" data-ativo ${p.ativo !== false ? 'checked' : ''} aria-label="Produto ativo no site">
          <span class="trilho-sw"></span>
          <span class="sw-texto">${p.ativo === false ? 'Inativo' : 'Ativo'}</span>
        </label>
      </li>`).join('')
      : `<li class="lista-vazia">${todos.length ? 'Nenhum produto com esse filtro.' : 'Nenhum produto ainda. Toque em “Novo produto” para começar.'}</li>`;
    visiveis = lista.map(p => p.id);
    atualizarSelecao();
  }

  /* Seleção para excluir vários de uma vez */
  function atualizarSelecao() {
    for (const id of [...selecionados]) if (!dados.produtos.some(p => p.id === id)) selecionados.delete(id);
    const n = selecionados.size;
    const b = $('#excluir-lote');
    b.disabled = !n;
    b.textContent = n ? `Excluir selecionados (${n})` : 'Excluir selecionados';
    const todos = $('#sel-todos');
    const marcados = visiveis.filter(id => selecionados.has(id)).length;
    todos.checked = visiveis.length > 0 && marcados === visiveis.length;
    todos.indeterminate = marcados > 0 && marcados < visiveis.length;
    todos.disabled = !visiveis.length;
  }
  $('#lista').addEventListener('change', e => {
    if (!e.target.matches('[data-sel]')) return;
    const li = e.target.closest('.item');
    if (e.target.checked) selecionados.add(li.dataset.id); else selecionados.delete(li.dataset.id);
    li.classList.toggle('selecionado', e.target.checked);
    atualizarSelecao();
  });
  $('#sel-todos').addEventListener('change', e => {
    visiveis.forEach(id => e.target.checked ? selecionados.add(id) : selecionados.delete(id));
    renderLista();
  });
  $('#excluir-lote').addEventListener('click', async () => {
    const alvo = dados.produtos.filter(p => selecionados.has(p.id));
    if (!alvo.length) return;
    const nomes = alvo.slice(0, 8).map(p => '• ' + p.nome).join('\n') + (alvo.length > 8 ? `\n… e mais ${alvo.length - 8}` : '');
    if (!confirm(`Excluir ${alvo.length} produto${alvo.length > 1 ? 's' : ''}? Isso não pode ser desfeito.\n\n${nomes}\n\nSe quiser só tirar do site por um tempo, use o botão Ativo.`)) return;
    const anterior = [...dados.produtos];
    const ids = new Set(alvo.map(p => p.id));
    const fotosUsadas = new Set(dados.produtos.filter(p => !ids.has(p.id)).flatMap(p => p.imagens || []));
    const remover = [...new Set(alvo.flatMap(p => p.imagens || []))].filter(c => c.startsWith('img/produtos/') && !fotosUsadas.has(c));
    dados.produtos = dados.produtos.filter(p => !ids.has(p.id));
    const b = $('#excluir-lote'); b.disabled = true; b.textContent = 'Excluindo…';
    try {
      await salvar(`Exclui ${alvo.length} produto${alvo.length > 1 ? 's' : ''}: ${alvo.map(p => p.nome).join(', ')}`.slice(0, 300), { remover });
      selecionados.clear();
      renderLista();
      avisar(`${alvo.length} produto${alvo.length > 1 ? 's excluídos' : ' excluído'}`);
    } catch (_) {
      dados.produtos = anterior;
      renderLista();
    }
  });

  $('#lista').addEventListener('click', e => {
    const li = e.target.closest('.item'); if (!li) return;
    if (e.target.closest('[data-editar]')) abrirEditor(li.dataset.id);
    const b = e.target.closest('[data-passo]');
    if (b) {
      const p = dados.produtos.find(x => x.id === li.dataset.id);
      mudarEstoque(p, li, (p.estoque ?? 0) + +b.dataset.passo);
    }
  });

  /* Estoque na lista: muda na hora e salva um pouco depois do último toque */
  const esperaEstoque = {};
  const valorEstoque = v => { const t = String(v ?? '').replace(/\D/g, ''); return t === '' ? null : Math.min(9999, parseInt(t, 10)); };
  function mudarEstoque(p, li, novo) {
    novo = novo == null ? null : Math.max(0, Math.min(9999, novo));
    if (!esperaEstoque[p.id]) esperaEstoque[p.id] = { antes: p.estoque ?? null };
    if (novo == null) delete p.estoque; else p.estoque = novo;
    const caixa = li.querySelector('.estoque-ctrl');
    caixa.querySelector('input').value = novo ?? '';
    caixa.querySelector('[data-passo="-1"]').disabled = novo == null || novo <= 0;
    caixa.classList.toggle('zerado', novo === 0);
    status('Alteração de estoque ainda não salva…');
    clearTimeout(esperaEstoque[p.id].t);
    esperaEstoque[p.id].t = setTimeout(async () => {
      const { antes } = esperaEstoque[p.id];
      delete esperaEstoque[p.id];
      if ((p.estoque ?? null) === antes) { status(''); return; }
      try {
        await salvar(`Estoque: ${p.nome} (${p.estoque ?? 'sem controle'})`);
        renderLista();
      } catch (_) { if (antes == null) delete p.estoque; else p.estoque = antes; renderLista(); }
    }, 1200);
  }
  $('#lista').addEventListener('input', e => {
    if (!e.target.matches('[data-estoque]')) return;
    const li = e.target.closest('.item');
    mudarEstoque(dados.produtos.find(x => x.id === li.dataset.id), li, valorEstoque(e.target.value));
  });
  $('#lista').addEventListener('focusin', e => { if (e.target.matches('[data-estoque]')) e.target.select(); });
  $('#lista').addEventListener('change', async e => {
    if (!e.target.matches('[data-ativo]')) return;
    const li = e.target.closest('.item');
    const p = dados.produtos.find(x => x.id === li.dataset.id);
    const antes = p.ativo;
    p.ativo = e.target.checked;
    renderLista();
    try {
      await salvar(`${p.ativo ? 'Ativa' : 'Inativa'} produto: ${p.nome}`);
      avisar(p.ativo ? 'Produto ativado' : 'Produto inativado');
    } catch (_) { p.ativo = antes; renderLista(); }
  });

  /* ===================== Editor ===================== */
  const form = $('#form-produto');
  form.querySelector('.campo-estoque').addEventListener('click', e => {
    const b = e.target.closest('[data-passo]'); if (!b) return;
    const atual = valorEstoque(form.estoque.value) ?? 0;
    form.estoque.value = Math.max(0, Math.min(9999, atual + +b.dataset.passo));
  });
  let editando = null;         // produto original (ou null se novo)
  let fotosForm = [];          // caminhos
  let novasFotos = {};         // caminho -> base64 (ainda não enviadas)
  let focoAntes = null;

  function numero(v) {
    if (v == null) return null;
    let t = String(v).trim().replace(/[R$\s]/g, '');
    if (!t) return null;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    const n = parseFloat(t);
    return isNaN(n) ? NaN : Math.round(n * 100) / 100;
  }
  const paraCampo = v => typeof v === 'number' ? v.toFixed(2).replace('.', ',') : '';

  function opcoes(sel, lista, valor) {
    const itens = [...lista];
    if (valor && !itens.includes(valor)) itens.push(valor);
    sel.innerHTML = itens.map(i => `<option ${i === valor ? 'selected' : ''}>${esc(i)}</option>`).join('');
  }

  function abrirEditor(id) {
    editando = id ? dados.produtos.find(p => p.id === id) : null;
    const p = editando || { ativo: true, marca: dados.marcas[0], categoria: dados.categorias[0], tamanhos: [], imagens: [] };
    focoAntes = document.activeElement;
    $('#editor-titulo').textContent = editando ? 'Editar produto' : 'Novo produto';
    $('#excluir').hidden = !editando;
    form.reset();
    form.nome.value = p.nome || '';
    opcoes($('#sel-marca'), dados.marcas, p.marca);
    opcoes($('#sel-categoria'), dados.categorias, p.categoria);
    form.preco.value = paraCampo(p.preco);
    form.precoAntigo.value = paraCampo(p.precoAntigo);
    form.descricao.value = p.descricao || '';
    form.selo.value = p.selo || '';
    form.destaque.checked = !!p.destaque;
    form.ativo.checked = p.ativo !== false;
    form.estoque.value = p.estoque ?? '';
    $('#tamanhos').innerHTML = '';
    (p.tamanhos || []).forEach(t => addTamanho(t.rotulo, paraCampo(t.preco)));
    atualizarAtalhos();
    fotosForm = [...(p.imagens || [])];
    novasFotos = {};
    renderFotos();
    form.querySelectorAll('.invalido').forEach(x => x.classList.remove('invalido'));

    $('#gaveta').hidden = false;
    document.body.classList.add('travado');
    requestAnimationFrame(() => $('#gaveta').classList.add('aberta'));
    form.querySelector('.gaveta-corpo').scrollTop = 0;
    setTimeout(() => form.nome.focus({ preventScroll: true }), 50);
  }

  function fecharEditor() {
    $('#gaveta').classList.remove('aberta');
    document.body.classList.remove('travado');
    setTimeout(() => { $('#gaveta').hidden = true; }, 220);
    focoAntes?.focus?.();
  }
  $('#gaveta').addEventListener('click', e => { if (e.target.closest('[data-fechar]')) fecharEditor(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#gaveta').hidden) fecharEditor(); });
  $('#novo').addEventListener('click', () => abrirEditor(null));

  /* Tamanhos */
  function addTamanho(rotulo = '', valor = '') {
    const div = document.createElement('div');
    div.className = 'tam-linha';
    div.innerHTML = `
      <input class="tam-rotulo" placeholder="100 ml" value="${esc(rotulo)}" aria-label="Tamanho">
      <input class="tam-preco" inputmode="decimal" placeholder="Mesmo valor" value="${esc(valor)}" aria-label="Valor deste tamanho (opcional)">
      <button type="button" class="x" aria-label="Remover tamanho">✕</button>`;
    $('#tamanhos').appendChild(div);
    return div;
  }
  $('#add-tam').addEventListener('click', () => { addTamanho().querySelector('input').focus(); atualizarAtalhos(); });
  $('#tamanhos').addEventListener('click', e => {
    if (e.target.closest('.x')) { e.target.closest('.tam-linha').remove(); atualizarAtalhos(); }
  });
  $('#tamanhos').addEventListener('input', atualizarAtalhos);

  // Sugestões rápidas de tamanho conforme a categoria
  function atualizarAtalhos() {
    const cat = semAcento(form.categoria.value);
    const sugestoes = cat.includes('lingerie') || cat.includes('roupa')
      ? ['P', 'M', 'G', 'GG']
      : ['30 ml', '50 ml', '75 ml', '100 ml', '200 ml'];
    const usados = new Set([...document.querySelectorAll('.tam-rotulo')].map(i => i.value.trim().toLowerCase()));
    $('#atalhos-tam').innerHTML = sugestoes.filter(s => !usados.has(s.toLowerCase()))
      .map(s => `<button type="button" class="chip">+ ${esc(s)}</button>`).join('');
  }
  $('#sel-categoria').addEventListener('change', atualizarAtalhos);
  $('#atalhos-tam').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const vazio = [...document.querySelectorAll('.tam-rotulo')].find(i => !i.value.trim());
    if (vazio) vazio.value = b.textContent.replace('+ ', ''); else addTamanho(b.textContent.replace('+ ', ''));
    atualizarAtalhos();
  });

  /* Fotos */
  function renderFotos() {
    $('#fotos').innerHTML = fotosForm.map((c, i) => `
      <div class="foto-item" draggable="true" data-i="${i}">
        <img src="${esc(foto(c))}" alt="Foto ${i + 1}">
        ${i === 0 ? '<span class="capa">Capa</span>' : ''}
        <div class="foto-acoes">
          ${i > 0 ? `<button type="button" data-mover="${i}" aria-label="Mover para a esquerda">‹</button>` : ''}
          <button type="button" data-remover="${i}" aria-label="Remover foto">✕</button>
        </div>
      </div>`).join('');
  }
  $('#fotos').addEventListener('click', e => {
    const r = e.target.closest('[data-remover]'), m = e.target.closest('[data-mover]');
    if (r) { const c = fotosForm.splice(+r.dataset.remover, 1)[0]; delete novasFotos[c]; renderFotos(); }
    if (m) { const i = +m.dataset.mover; [fotosForm[i - 1], fotosForm[i]] = [fotosForm[i], fotosForm[i - 1]]; renderFotos(); }
  });
  // Arrastar para reordenar
  let arrastando = null;
  $('#fotos').addEventListener('dragstart', e => { arrastando = +e.target.closest('.foto-item')?.dataset.i; });
  $('#fotos').addEventListener('dragover', e => { if (arrastando != null) e.preventDefault(); });
  $('#fotos').addEventListener('drop', e => {
    e.preventDefault();
    const alvo = e.target.closest('.foto-item');
    if (alvo && arrastando != null) {
      const [c] = fotosForm.splice(arrastando, 1);
      fotosForm.splice(+alvo.dataset.i, 0, c);
      renderFotos();
    }
    arrastando = null;
  });

  $('#input-fotos').addEventListener('change', e => { adicionarFotos(e.target.files); e.target.value = ''; });
  const soltar = $('#soltar');
  ['dragenter', 'dragover'].forEach(ev => soltar.addEventListener(ev, e => { e.preventDefault(); soltar.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach(ev => soltar.addEventListener(ev, () => soltar.classList.remove('sobre')));
  soltar.addEventListener('drop', e => { e.preventDefault(); adicionarFotos(e.dataTransfer.files); });

  async function adicionarFotos(arquivos) {
    const lista = [...arquivos].filter(f => f.type.startsWith('image/'));
    if (!lista.length) return;
    status('Preparando fotos…');
    for (const f of lista) {
      try {
        const dataUrl = await reduzir(f, 1400, 0.85);
        const caminho = `img/produtos/${slug(form.nome.value) || 'produto'}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`;
        previas[caminho] = dataUrl;
        novasFotos[caminho] = dataUrl.split(',')[1];
        fotosForm.push(caminho);
      } catch (err) {
        avisar('Não foi possível abrir a foto ' + f.name, true);
      }
    }
    status('');
    renderFotos();
  }

  // Reduz a foto para carregar rápido no celular dos clientes
  async function reduzir(arquivo, max, qualidade) {
    let fonte;
    try { fonte = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); }
    catch (_) {
      fonte = await new Promise((ok, erro) => {
        const im = new Image(); im.onload = () => ok(im); im.onerror = erro; im.src = URL.createObjectURL(arquivo);
      });
    }
    const w = fonte.width, h = fonte.height;
    const k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(fonte, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', qualidade);
  }

  /* Salvar produto */
  form.addEventListener('submit', async e => {
    e.preventDefault();
    form.querySelectorAll('.invalido').forEach(x => x.classList.remove('invalido'));
    const erros = [];
    const nome = form.nome.value.trim();
    const valor = numero(form.preco.value);
    const antigo = numero(form.precoAntigo.value);
    if (!nome) erros.push([form.nome, 'Preencha o nome do produto.']);
    if (valor == null || isNaN(valor) || valor < 0) erros.push([form.preco, 'Preencha o valor. Ex.: 129,90']);
    if (antigo != null && isNaN(antigo)) erros.push([form.precoAntigo, 'Valor antigo inválido. Ex.: 159,90']);
    const tamanhos = [];
    document.querySelectorAll('.tam-linha').forEach(l => {
      const rotulo = l.querySelector('.tam-rotulo').value.trim();
      const pv = numero(l.querySelector('.tam-preco').value);
      if (!rotulo) return;
      if (pv != null && isNaN(pv)) erros.push([l.querySelector('.tam-preco'), `Valor do tamanho ${rotulo} inválido.`]);
      tamanhos.push({ rotulo, preco: pv != null && !isNaN(pv) && pv !== valor ? pv : null });
    });
    if (erros.length) {
      erros.forEach(([el]) => el.classList.add('invalido'));
      erros[0][0].focus();
      avisar(erros[0][1], true);
      return;
    }

    const id = editando?.id || idUnico(slug(nome));
    const produto = {
      id, nome,
      marca: form.marca.value, categoria: form.categoria.value,
      preco: valor, precoAntigo: antigo && antigo > valor ? antigo : null,
      selo: form.selo.value.trim(),
      tamanhos,
      descricao: form.descricao.value.trim(),
      imagens: [...fotosForm],
      ativo: form.ativo.checked,
      destaque: form.destaque.checked,
    };
    const estoque = valorEstoque(form.estoque.value);
    if (estoque != null) produto.estoque = estoque;

    const fotos = fotosForm.filter(c => novasFotos[c]).map(c => ({ caminho: c, base64: novasFotos[c] }));
    const remover = (editando?.imagens || []).filter(c => c.startsWith('img/produtos/') && !fotosForm.includes(c));

    const anterior = JSON.parse(JSON.stringify(dados.produtos));
    if (editando) dados.produtos[dados.produtos.indexOf(editando)] = produto;
    else dados.produtos.unshift(produto);

    const btn = $('#salvar');
    btn.disabled = true; btn.textContent = fotos.length ? 'Enviando fotos…' : 'Salvando…';
    try {
      await salvar(`${editando ? 'Edita' : 'Cria'} produto: ${nome}`, { fotos, remover });
      fecharEditor();
      renderLista();
      avisar(editando ? 'Produto atualizado' : 'Produto criado');
    } catch (_) {
      dados.produtos = anterior;
    } finally {
      btn.disabled = false; btn.textContent = 'Salvar produto';
    }
  });

  function idUnico(base) {
    let id = base, n = 2;
    while (dados.produtos.some(p => p.id === id)) id = `${base}-${n++}`;
    return id;
  }

  $('#excluir').addEventListener('click', async () => {
    if (!editando) return;
    if (!confirm(`Excluir “${editando.nome}”? Isso não pode ser desfeito.\n\nSe quiser só tirar do site por um tempo, use o botão Ativo.`)) return;
    const anterior = [...dados.produtos];
    const p = editando;
    dados.produtos = dados.produtos.filter(x => x !== p);
    try {
      await salvar(`Exclui produto: ${p.nome}`, { remover: (p.imagens || []).filter(c => c.startsWith('img/produtos/')) });
      fecharEditor(); renderLista(); avisar('Produto excluído');
    } catch (_) { dados.produtos = anterior; }
  });

  /* ===================== Categorias e marcas ===================== */
  function renderListas() {
    for (const tipo of ['categorias', 'marcas']) {
      const campo = tipo === 'categorias' ? 'categoria' : 'marca';
      $('#lista-' + tipo).innerHTML = dados[tipo].map((nome, i) => {
        const uso = dados.produtos.filter(p => p[campo] === nome).length;
        return `<li>
          <span>${esc(nome)} <small>${uso === 1 ? '1 produto' : uso + ' produtos'}</small></span>
          <span class="item-acoes">
            ${i > 0 ? `<button type="button" data-tipo="${tipo}" data-subir="${i}" aria-label="Subir">↑</button>` : ''}
            <button type="button" data-tipo="${tipo}" data-renomear="${i}">Renomear</button>
            <button type="button" data-tipo="${tipo}" data-apagar="${i}" ${uso ? 'disabled title="Em uso por produtos"' : ''}>Remover</button>
          </span>
        </li>`;
      }).join('');
    }
  }

  document.querySelectorAll('.add-item').forEach(f => f.addEventListener('submit', async e => {
    e.preventDefault();
    const tipo = f.dataset.lista, input = f.querySelector('input');
    const nome = input.value.trim();
    if (!nome) return;
    if (dados[tipo].some(x => semAcento(x) === semAcento(nome))) { avisar('Esse nome já existe.', true); return; }
    dados[tipo].push(nome);
    renderListas();
    try { await salvar(`Adiciona ${tipo === 'categorias' ? 'categoria' : 'marca'}: ${nome}`); input.value = ''; avisar('Adicionado'); }
    catch (_) { dados[tipo].pop(); renderListas(); }
  }));

  document.querySelector('#aba-listas').addEventListener('click', async e => {
    const b = e.target.closest('button[data-tipo]'); if (!b) return;
    const tipo = b.dataset.tipo, campo = tipo === 'categorias' ? 'categoria' : 'marca';
    const copia = JSON.parse(JSON.stringify(dados));
    if (b.dataset.apagar != null) {
      const nome = dados[tipo][+b.dataset.apagar];
      if (!confirm(`Remover “${nome}”?`)) return;
      dados[tipo].splice(+b.dataset.apagar, 1);
    } else if (b.dataset.subir != null) {
      const i = +b.dataset.subir;
      [dados[tipo][i - 1], dados[tipo][i]] = [dados[tipo][i], dados[tipo][i - 1]];
    } else if (b.dataset.renomear != null) {
      const antigo = dados[tipo][+b.dataset.renomear];
      const novo = (prompt('Novo nome:', antigo) || '').trim();
      if (!novo || novo === antigo) return;
      dados[tipo][+b.dataset.renomear] = novo;
      dados.produtos.forEach(p => { if (p[campo] === antigo) p[campo] = novo; });
      if (campo === 'marca') (dados.revistas || []).forEach(r => { if (r.marca === antigo) r.marca = novo; });
    }
    renderListas(); renderLista();
    try { await salvar(`Atualiza ${tipo}`); }
    catch (_) { dados = copia; renderListas(); renderLista(); }
  });

  /* ===================== Destaques do topo ===================== */
  function vitrineAtual() {
    const ok = dados.produtos.filter(p => p.ativo !== false && p.imagens?.length);
    const v = (dados.config.vitrine || []).filter(id => ok.some(p => p.id === id));
    for (const p of [...ok.filter(p => p.destaque), ...ok]) { if (v.length >= 3) break; if (!v.includes(p.id)) v.push(p.id); }
    if (!dados.config.vitrine?.length && v.length === 3) [v[0], v[1]] = [v[1], v[0]];
    return { ok, v };
  }
  function preencherTopo() {
    const { ok, v } = vitrineAtual();
    const vazio = ok.length < 3;
    $('#form-topo .dica').textContent = vazio
      ? 'Cadastre pelo menos 3 produtos ativos com foto para escolher os destaques do topo. Enquanto isso, o topo do site aparece sem destaques.'
      : 'Escolha os 3 perfumes que aparecem no topo do site. O do meio fica maior, com o selo “Top 1”.';
    $('#form-topo .topo-slots').hidden = vazio;
    $('#form-topo button').hidden = vazio;
    ['v0', 'v1', 'v2'].forEach((k, i) => {
      $('#' + k).innerHTML = ok.map(p => `<option value="${esc(p.id)}" ${p.id === v[i] ? 'selected' : ''}>${esc(p.nome)} (${esc(p.marca)})</option>`).join('');
      fotoSlot(k);
    });
  }
  function fotoSlot(k) {
    const p = dados.produtos.find(x => x.id === $('#' + k).value);
    $('#foto-' + k).innerHTML = p?.imagens?.[0] ? `<img src="${esc(foto(p.imagens[0]))}" alt="">` : '';
  }
  ['v0', 'v1', 'v2'].forEach(k => $('#' + k).addEventListener('change', () => fotoSlot(k)));
  $('#form-topo').addEventListener('submit', async e => {
    e.preventDefault();
    const ids = ['v0', 'v1', 'v2'].map(k => $('#' + k).value);
    if (new Set(ids).size < ids.length) { avisar('Escolha 3 produtos diferentes.', true); return; }
    const antes = dados.config.vitrine;
    dados.config.vitrine = ids;
    try { await salvar('Atualiza destaques do topo'); avisar('Destaques salvos'); }
    catch (_) { dados.config.vitrine = antes; }
  });

  /* ===================== Revistas (PDF) ===================== */
  const LIMITE_PDF = 60 * 1024 * 1024; // a API do GitHub não aceita arquivos muito grandes
  let pdfEscolhido = null;

  function mb(bytes) { return (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB'; }

  function renderRevistas() {
    opcoes($('#rev-marca'), dados.marcas, $('#rev-marca').value || dados.marcas[0]);
    const ul = $('#lista-revistas');
    if (!dados.revistas.length) { ul.innerHTML = '<li class="lista-vazia">Nenhuma revista ainda. Suba a primeira ao lado.</li>'; return; }
    ul.innerHTML = dados.revistas.map((r, i) => `<li>
      <span class="rev-capa">${r.capa ? `<img src="${esc(foto(r.capa))}" alt="">` : ''}</span>
      <span class="rev-texto">
        <strong>${esc(r.titulo)}</strong>
        <span>${esc([r.marca, r.tamanho ? mb(r.tamanho) : ''].filter(Boolean).join(' · '))}</span>
        <a href="${esc(foto(r.arquivo))}" target="_blank" rel="noopener">Abrir PDF</a>
      </span>
      <span class="rev-acoes">
        ${i > 0 ? `<button type="button" data-rev-subir="${i}">Subir na lista</button>` : ''}
        <button type="button" data-rev-remover="${i}">Remover</button>
      </span>
    </li>`).join('');
  }

  function escolherPdf(arquivo) {
    if (!arquivo) return;
    if (arquivo.type !== 'application/pdf' && !/\.pdf$/i.test(arquivo.name)) { avisar('Escolha um arquivo PDF.', true); return; }
    if (arquivo.size > LIMITE_PDF) {
      avisar(`Esse PDF tem ${mb(arquivo.size)}. O limite é 60 MB. Diminua o arquivo (por exemplo no site ilovepdf.com, opção “Comprimir PDF”) e tente de novo.`, true);
      return;
    }
    pdfEscolhido = arquivo;
    $('#soltar-pdf').classList.add('tem-arquivo');
    $('#pdf-escolhido').innerHTML = `<strong>${esc(arquivo.name)}</strong><br><small>${mb(arquivo.size)} · toque para trocar</small>`;
    const f = $('#form-revista');
    if (!f.titulo.value.trim()) f.titulo.value = arquivo.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 70);
  }
  $('#input-pdf').addEventListener('change', e => { escolherPdf(e.target.files[0]); e.target.value = ''; });
  const soltarPdf = $('#soltar-pdf');
  ['dragenter', 'dragover'].forEach(ev => soltarPdf.addEventListener(ev, e => { e.preventDefault(); soltarPdf.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach(ev => soltarPdf.addEventListener(ev, () => soltarPdf.classList.remove('sobre')));
  soltarPdf.addEventListener('drop', e => { e.preventDefault(); escolherPdf(e.dataTransfer.files[0]); });

  function lerBase64(arquivo) {
    return new Promise((ok, erro) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result).split(',')[1]);
      fr.onerror = () => erro(fr.error);
      fr.readAsDataURL(arquivo);
    });
  }

  // Desenha a primeira página do PDF como capa (usa o PDF.js, carregado só quando precisa)
  let pdfjs = null;
  function carregarPdfJs() {
    if (pdfjs) return pdfjs;
    pdfjs = new Promise((ok, erro) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      s.onload = () => {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        ok(window.pdfjsLib);
      };
      s.onerror = () => { pdfjs = null; erro(new Error('pdf.js')); };
      document.head.appendChild(s);
    });
    return pdfjs;
  }
  async function gerarCapa(arquivo) {
    const lib = await carregarPdfJs();
    const doc = await lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }).promise;
    const pagina = await doc.getPage(1);
    const v1 = pagina.getViewport({ scale: 1 });
    const viewport = pagina.getViewport({ scale: 800 / v1.width });
    const c = document.createElement('canvas');
    c.width = Math.round(viewport.width); c.height = Math.round(viewport.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pagina.render({ canvasContext: ctx, viewport }).promise;
    doc.destroy();
    return c.toDataURL('image/jpeg', 0.82);
  }

  $('#form-revista').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    if (!f.reportValidity()) return;
    if (!pdfEscolhido) { avisar('Escolha o PDF da revista.', true); return; }
    const btn = $('#btn-revista');
    btn.disabled = true;
    try {
      const titulo = f.titulo.value.trim();
      const base = `${slug(titulo) || 'revista'}-${Date.now().toString(36)}`;
      const r = { id: base, titulo, marca: f.marca.value, arquivo: `revistas/${base}.pdf`, tamanho: pdfEscolhido.size, data: new Date().toISOString().slice(0, 10), ativo: true };
      const arquivos = [];
      btn.textContent = 'Criando a capa…';
      try {
        const capa = await gerarCapa(pdfEscolhido);
        r.capa = `img/revistas/${base}.jpg`;
        previas[r.capa] = capa;
        arquivos.push({ caminho: r.capa, base64: capa.split(',')[1] });
      } catch (err) { console.warn('Sem capa', err); }
      btn.textContent = 'Preparando o PDF…';
      arquivos.push({ caminho: r.arquivo, base64: await lerBase64(pdfEscolhido) });
      previas[r.arquivo] = URL.createObjectURL(pdfEscolhido);
      btn.textContent = `Enviando ${mb(pdfEscolhido.size)}…`;
      dados.revistas.unshift(r);
      renderRevistas();
      try {
        await salvar(`Adiciona revista: ${titulo}`, { fotos: arquivos });
        avisar('Revista publicada. Aparece no site em cerca de 1 minuto.');
        f.reset(); pdfEscolhido = null;
        $('#soltar-pdf').classList.remove('tem-arquivo');
        $('#pdf-escolhido').innerHTML = '<strong>Escolher o PDF</strong> ou arraste aqui<br><small>Até 60 MB</small>';
      } catch (_) {
        dados.revistas = dados.revistas.filter(x => x !== r);
      }
      renderRevistas();
    } catch (err) {
      avisar('Não foi possível ler esse PDF. Tente outro arquivo.', true);
    } finally {
      btn.disabled = false; btn.textContent = 'Publicar revista';
    }
  });

  // Remover pede um segundo toque para confirmar
  $('#lista-revistas').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const copia = dados.revistas.slice();
    if (b.dataset.revSubir != null) {
      const i = +b.dataset.revSubir;
      [dados.revistas[i - 1], dados.revistas[i]] = [dados.revistas[i], dados.revistas[i - 1]];
      renderRevistas();
      try { await salvar('Muda a ordem das revistas'); } catch (_) { dados.revistas = copia; renderRevistas(); }
      return;
    }
    if (b.dataset.revRemover != null) {
      if (!b.classList.contains('confirmar')) {
        b.classList.add('confirmar'); b.textContent = 'Confirmar';
        setTimeout(() => { if (b.isConnected) { b.classList.remove('confirmar'); b.textContent = 'Remover'; } }, 4000);
        return;
      }
      const [r] = dados.revistas.splice(+b.dataset.revRemover, 1);
      renderRevistas();
      try { await salvar(`Remove revista: ${r.titulo}`, { remover: [r.arquivo, r.capa].filter(Boolean) }); avisar('Revista removida'); }
      catch (_) { dados.revistas = copia; renderRevistas(); }
    }
  });

  /* ===================== Pedidos ===================== */
  // Os pedidos ficam em pedidos.dat, criptografados com uma senha da Georgia
  // (AES-GCM com chave derivada por PBKDF2). O repositório é público, então
  // nada com nome de cliente pode ir em texto aberto.
  const CHAVE_SENHA = 'georgia-pedidos-senha';
  const SITUACOES = { novo: 'Novo', pago: 'Pago', entregue: 'Entregue', cancelado: 'Cancelado' };
  const ped = { lista: null, chave: null, sal: null, arquivoExiste: false, mes: '', filtro: '', editando: null };

  const b64 = bytes => { let t = ''; bytes.forEach(b => { t += String.fromCharCode(b); }); return btoa(t); };
  const deB64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));

  async function derivarChave(senha, sal) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: 250000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function cifrar(lista) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, ped.chave, new TextEncoder().encode(JSON.stringify(lista)));
    return JSON.stringify({ v: 1, sal: b64(ped.sal), iv: b64(iv), dados: b64(new Uint8Array(ct)) }) + '\n';
  }
  async function decifrar(texto, senha) {
    const arq = JSON.parse(texto);
    const sal = deB64(arq.sal);
    const chave = await derivarChave(senha, sal);
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(arq.iv) }, chave, deB64(arq.dados));
    return { lista: JSON.parse(new TextDecoder().decode(claro)), chave, sal };
  }

  function lerSenhaGuardada() { try { return localStorage.getItem(CHAVE_SENHA) || ''; } catch (_) { return ''; } }
  function guardarSenha(senha) { try { senha ? localStorage.setItem(CHAVE_SENHA, senha) : localStorage.removeItem(CHAVE_SENHA); } catch (_) {} }

  let textoPedidos;
  async function abrirPedidos() {
    if (ped.lista) { renderPedidos(); return; }
    if (!window.crypto?.subtle) { mostrarTrava('Este navegador não consegue abrir os pedidos. Use o Chrome ou o Safari atualizados.'); return; }
    try { textoPedidos = await gh.lerTexto(ARQ_PEDIDOS); }
    catch (e) { avisar('Não foi possível carregar os pedidos: ' + e.message, true); return; }
    ped.arquivoExiste = !!textoPedidos;
    const guardada = lerSenhaGuardada();
    if (guardada && await destrancar(guardada, false)) return;
    mostrarTrava();
  }

  function mostrarTrava(erro = '') {
    const novo = !ped.arquivoExiste;
    $('#pedidos-trava').hidden = false;
    $('#pedidos-painel').hidden = true;
    $('#trava-dica').textContent = novo
      ? 'Crie uma senha para os pedidos. Eles ficam guardados com essa senha, porque o site é público e os pedidos têm o nome das clientes. Anote a senha: sem ela não dá para ver os pedidos.'
      : 'Digite a senha dos pedidos.';
    $('#trava-rotulo').textContent = novo ? 'Crie uma senha (mínimo 4 caracteres)' : 'Senha dos pedidos';
    $('#trava-conf-campo').hidden = !novo;
    $('#trava-senha').autocomplete = novo ? 'new-password' : 'current-password';
    $('#trava-btn').textContent = novo ? 'Criar e abrir' : 'Abrir pedidos';
    $('#trava-erro').hidden = !erro; $('#trava-erro').textContent = erro;
  }

  async function destrancar(senha, mostrarErro = true) {
    try {
      if (ped.arquivoExiste) {
        Object.assign(ped, await decifrar(textoPedidos, senha));
      } else {
        ped.sal = crypto.getRandomValues(new Uint8Array(16));
        ped.chave = await derivarChave(senha, ped.sal);
        ped.lista = [];
      }
    } catch (_) {
      if (mostrarErro) mostrarTrava('Senha errada. Tente de novo.');
      return false;
    }
    $('#pedidos-trava').hidden = true;
    $('#pedidos-painel').hidden = false;
    renderPedidos();
    return true;
  }

  $('#form-trava').addEventListener('submit', async e => {
    e.preventDefault();
    const senha = $('#trava-senha').value;
    if (senha.length < 4) { mostrarTrava('A senha precisa ter pelo menos 4 caracteres.'); return; }
    if (!ped.arquivoExiste && senha !== $('#trava-conf').value) { mostrarTrava('As duas senhas não são iguais.'); return; }
    $('#trava-btn').disabled = true;
    const ok = await destrancar(senha);
    $('#trava-btn').disabled = false;
    if (ok) {
      guardarSenha($('#trava-lembrar').checked ? senha : '');
      $('#trava-senha').value = $('#trava-conf').value = '';
    }
  });
  $('#ped-trancar').addEventListener('click', () => {
    guardarSenha('');
    Object.assign(ped, { lista: null, chave: null });
    abrirPedidos();
  });

  async function salvarPedidos(estoqueMudou) {
    const conteudo = await cifrar(ped.lista);
    await salvar(estoqueMudou ? 'Atualiza pedidos e estoque' : 'Atualiza pedidos',
      { fotos: [{ caminho: ARQ_PEDIDOS, base64: paraBase64(conteudo) }] });
    ped.arquivoExiste = true; textoPedidos = conteudo;
    status(estoqueMudou ? 'Pedido salvo. O estoque no site atualiza em cerca de 1 minuto.' : 'Pedidos salvos.', 'ok');
  }

  /* ---- Contas ---- */
  const totalPedido = p => p.itens.reduce((t, i) => t + (typeof i.preco === 'number' ? i.preco * i.qtd : 0), 0);
  const mesDe = d => (d || '').slice(0, 7);
  const hojeISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const nomeMes = m => {
    const [a, n] = m.split('-').map(Number);
    const t = new Date(a, n - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  const dataCurta = d => d ? d.split('-').reverse().slice(0, 2).join('/') : '';

  function renderPedidos() {
    const meses = [...new Set([mesDe(hojeISO()), ...ped.lista.map(p => mesDe(p.data))])].filter(Boolean).sort().reverse();
    if (!meses.includes(ped.mes)) ped.mes = meses[0];
    $('#ped-mes').innerHTML = meses.map(m => `<option value="${m}" ${m === ped.mes ? 'selected' : ''}>${nomeMes(m)}</option>`).join('') +
      `<option value="todos" ${ped.mes === 'todos' ? 'selected' : ''}>Todos os meses</option>`;

    const doMes = ped.lista.filter(p => ped.mes === 'todos' || mesDe(p.data) === ped.mes);
    const validos = doMes.filter(p => p.status !== 'cancelado');
    const vendido = validos.reduce((t, p) => t + totalPedido(p), 0);
    const receber = validos.filter(p => p.status === 'novo').reduce((t, p) => t + totalPedido(p), 0);
    const entregar = validos.filter(p => p.status !== 'entregue').length;
    const contagem = {};
    validos.forEach(p => p.itens.forEach(i => { contagem[i.nome] = (contagem[i.nome] || 0) + i.qtd; }));
    const top = Object.entries(contagem).sort((a, b) => b[1] - a[1]).slice(0, 3);
    $('#ped-resumo').innerHTML = `
      <div class="ped-num"><span>Vendido</span><strong>${preco(vendido) || 'R$ 0,00'}</strong><small>${validos.length === 1 ? '1 pedido' : validos.length + ' pedidos'}</small></div>
      <div class="ped-num"><span>A receber</span><strong>${preco(receber) || 'R$ 0,00'}</strong><small>pedidos marcados como Novo</small></div>
      <div class="ped-num"><span>Falta entregar</span><strong>${entregar}</strong><small>${entregar === 1 ? 'pedido' : 'pedidos'}</small></div>
      <div class="ped-num ped-top"><span>Mais vendidos</span>${top.length ? `<ol>${top.map(([n, q]) => `<li>${esc(n)} <small>${q} un.</small></li>`).join('')}</ol>` : '<small>Nenhuma venda ainda</small>'}</div>`;

    $('#ped-filtros').innerHTML = [['', 'Todos'], ...Object.entries(SITUACOES)].map(([k, r]) => {
      const n = k ? doMes.filter(p => p.status === k).length : doMes.length;
      return `<button type="button" class="chip ${ped.filtro === k ? 'ativo' : ''}" data-st="${k}" aria-pressed="${ped.filtro === k}">${r} <small>${n}</small></button>`;
    }).join('');

    const lista = doMes.filter(p => !ped.filtro || p.status === ped.filtro)
      .sort((a, b) => (b.data + b.criado).localeCompare(a.data + a.criado));
    $('#ped-lista').innerHTML = lista.length ? lista.map(p => `
      <li class="item ped-item st-${p.status}" data-ped="${esc(p.id)}">
        <button class="item-abrir" data-ped-abrir>
          <span class="ped-data">${dataCurta(p.data)}</span>
          <span class="item-texto">
            <strong>${esc(p.cliente || 'Sem nome')}</strong>
            <span>${esc(p.itens.map(i => `${i.qtd}× ${i.nome}${i.tam ? ` (${i.tam})` : ''}`).join(', ') || 'Sem produtos')}</span>
            <span class="item-preco">${preco(totalPedido(p)) || 'R$ 0,00'}${p.obs ? ` · <em>${esc(p.obs)}</em>` : ''}</span>
          </span>
        </button>
        <select class="ped-st" data-ped-st aria-label="Situação do pedido">
          ${Object.entries(SITUACOES).map(([k, r]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${r}</option>`).join('')}
        </select>
      </li>`).join('')
      : `<li class="lista-vazia">${ped.lista.length ? 'Nenhum pedido aqui.' : 'Nenhum pedido ainda. Quando uma cliente mandar um pedido pelo WhatsApp, toque em “+ Novo pedido” e cole a mensagem.'}</li>`;
  }

  $('#ped-mes').addEventListener('change', e => { ped.mes = e.target.value; renderPedidos(); });
  $('#ped-filtros').addEventListener('click', e => {
    const b = e.target.closest('[data-st]'); if (!b) return;
    ped.filtro = b.dataset.st; renderPedidos();
  });
  $('#ped-lista').addEventListener('click', e => {
    if (e.target.closest('[data-ped-abrir]')) abrirPedido(e.target.closest('[data-ped]').dataset.ped);
  });
  $('#ped-lista').addEventListener('change', async e => {
    const sel = e.target.closest('[data-ped-st]'); if (!sel) return;
    const p = ped.lista.find(x => x.id === sel.closest('[data-ped]').dataset.ped);
    const antes = JSON.parse(JSON.stringify(p));
    const est = guardarEstoque();
    desfazerBaixa(p); p.status = sel.value; aplicarBaixa(p);
    renderPedidos(); renderLista();
    try { await salvarPedidos(est !== JSON.stringify(estoqueAtual())); avisar('Situação atualizada'); }
    catch (_) { Object.assign(p, antes); restaurarEstoque(est); renderPedidos(); renderLista(); }
  });

  /* ---- Estoque ---- */
  const conta = p => p.baixa && p.status !== 'cancelado';
  function mexerEstoque(p, sinal) {
    p.itens.forEach(i => {
      const prod = dados.produtos.find(x => x.id === i.produtoId);
      if (prod && typeof prod.estoque === 'number') prod.estoque = Math.max(0, prod.estoque + sinal * i.qtd);
    });
  }
  const desfazerBaixa = p => { if (conta(p)) mexerEstoque(p, +1); };
  const aplicarBaixa = p => { if (conta(p)) mexerEstoque(p, -1); };
  const estoqueAtual = () => dados.produtos.map(p => p.estoque ?? null);
  const guardarEstoque = () => JSON.stringify(estoqueAtual());
  function restaurarEstoque(json) {
    const v = JSON.parse(json);
    dados.produtos.forEach((p, i) => { if (v[i] == null) delete p.estoque; else p.estoque = v[i]; });
  }

  /* ---- Ler a mensagem do WhatsApp ---- */
  const dinheiro = t => { const m = String(t).match(/R\$\s*([\d.]+,\d{2}|\d+)/); return m ? +m[1].replace(/\./g, '').replace(',', '.') : null; };
  function lerMensagem(texto) {
    const linhas = texto.split(/\r?\n/);
    const itens = []; let cliente = '', atual = null;
    for (const bruta of linhas) {
      const l = bruta.trim();
      if (!l) continue;
      const nome = l.match(/^meu nome:\s*(.+)$/i);
      if (nome) { cliente = nome[1].trim(); continue; }
      if (/^\*?total/i.test(l)) { atual = null; continue; }
      const it = l.match(/^(?:\d+\.\s*)?\*([^*]+)\*(?:\s*\(([^)]+)\))?/);
      if (it) {
        atual = { nome: it[1].trim(), tam: (it[2] || '').trim(), qtd: 1, preco: null };
        itens.push(atual); continue;
      }
      if (!atual) continue;
      const q = l.match(/^quantidade:\s*(\d+)/i) || l.match(/^(\d+)\s*(?:×|x|un)/i);
      if (q) atual.qtd = Math.max(1, +q[1]);
      if (/R\$/.test(l) && atual.preco == null) atual.preco = dinheiro(l);
      if (/^https?:\/\//.test(l)) atual = null;
    }
    itens.forEach(i => {
      const prod = dados.produtos.find(p => semAcento(p.nome) === semAcento(i.nome));
      if (prod) i.produtoId = prod.id;
    });
    return { itens, cliente };
  }

  /* ---- Editor ---- */
  const fp = $('#form-pedido');
  function linhaItem(i = {}) {
    const d = document.createElement('div');
    d.className = 'ped-linha';
    d.innerHTML = `
      <input data-c="nome" list="ped-produtos" placeholder="Nome do produto" aria-label="Produto" value="${esc(i.nome || '')}">
      <input data-c="tam" placeholder="100 ml" aria-label="Tamanho" value="${esc(i.tam || '')}">
      <input data-c="qtd" inputmode="numeric" aria-label="Quantidade" value="${i.qtd || 1}">
      <input data-c="preco" inputmode="decimal" placeholder="0,00" aria-label="Valor unitário" value="${typeof i.preco === 'number' ? String(i.preco.toFixed(2)).replace('.', ',') : ''}">
      <button type="button" class="x" data-tirar-item aria-label="Tirar produto">✕</button>`;
    return d;
  }
  function lerItens() {
    return [...$('#ped-itens').children].map(d => {
      const v = c => d.querySelector(`[data-c="${c}"]`).value.trim();
      const nome = v('nome'); if (!nome) return null;
      const prod = dados.produtos.find(p => semAcento(p.nome) === semAcento(nome));
      const precoTxt = v('preco');
      return {
        nome, tam: v('tam'), qtd: Math.max(1, parseInt(v('qtd'), 10) || 1),
        preco: precoTxt ? +precoTxt.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.') || 0 : null,
        ...(prod ? { produtoId: prod.id } : {}),
      };
    }).filter(Boolean);
  }
  function atualizarTotal() { $('#ped-total').textContent = preco(totalPedido({ itens: lerItens() })) || 'R$ 0,00'; }

  function abrirPedido(id) {
    const p = id ? ped.lista.find(x => x.id === id) : null;
    ped.editando = p;
    $('#ped-titulo').textContent = p ? 'Editar pedido' : 'Novo pedido';
    $('#ped-colar-bloco').hidden = !!p;
    $('#ped-colar').value = '';
    $('#ped-excluir').hidden = !p;
    fp.cliente.value = p?.cliente || '';
    fp.telefone.value = p?.telefone || '';
    fp.data.value = p?.data || hojeISO();
    fp.status.value = p?.status || 'novo';
    fp.obs.value = p?.obs || '';
    fp.baixa.checked = p ? !!p.baixa : true;
    $('#ped-produtos').innerHTML = dados.produtos.map(x => `<option value="${esc(x.nome)}">`).join('');
    $('#ped-itens').innerHTML = '';
    (p?.itens.length ? p.itens : [{}]).forEach(i => $('#ped-itens').append(linhaItem(i)));
    atualizarTotal();
    fp.querySelectorAll('.invalido').forEach(x => x.classList.remove('invalido'));
    $('#gaveta-pedido').hidden = false;
    document.body.classList.add('travado');
    requestAnimationFrame(() => $('#gaveta-pedido').classList.add('aberta'));
    (p ? fp.cliente : $('#ped-colar')).focus();
  }
  function fecharPedido() {
    $('#gaveta-pedido').classList.remove('aberta');
    document.body.classList.remove('travado');
    setTimeout(() => { $('#gaveta-pedido').hidden = true; }, 250);
  }
  $('#ped-novo').addEventListener('click', () => abrirPedido(null));
  $('#gaveta-pedido').addEventListener('click', e => { if (e.target.closest('[data-fechar-pedido]')) fecharPedido(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#gaveta-pedido').hidden) fecharPedido(); });
  $('#ped-add-item').addEventListener('click', () => { const l = linhaItem(); $('#ped-itens').append(l); l.querySelector('input').focus(); });
  $('#ped-itens').addEventListener('click', e => {
    const b = e.target.closest('[data-tirar-item]'); if (!b) return;
    b.closest('.ped-linha').remove();
    if (!$('#ped-itens').children.length) $('#ped-itens').append(linhaItem());
    atualizarTotal();
  });
  $('#ped-itens').addEventListener('input', e => {
    // Ao escolher um produto do catálogo, preenche tamanho e valor
    if (e.target.dataset.c === 'nome') {
      const prod = dados.produtos.find(p => semAcento(p.nome) === semAcento(e.target.value.trim()));
      const linha = e.target.closest('.ped-linha');
      if (prod) {
        const tam = linha.querySelector('[data-c="tam"]'), pr = linha.querySelector('[data-c="preco"]');
        if (!tam.value) tam.value = prod.tamanhos?.[0]?.rotulo || '';
        if (!pr.value && typeof prod.preco === 'number') pr.value = prod.preco.toFixed(2).replace('.', ',');
      }
    }
    atualizarTotal();
  });
  $('#ped-ler').addEventListener('click', () => {
    const { itens, cliente } = lerMensagem($('#ped-colar').value);
    if (!itens.length) { avisar('Não encontrei produtos nessa mensagem. Preencha à mão abaixo.', true); return; }
    $('#ped-itens').innerHTML = '';
    itens.forEach(i => $('#ped-itens').append(linhaItem(i)));
    if (cliente && !fp.cliente.value) fp.cliente.value = cliente;
    atualizarTotal();
    const fora = itens.filter(i => !i.produtoId).length;
    avisar(`${itens.length === 1 ? '1 produto preenchido' : itens.length + ' produtos preenchidos'}${fora ? `. ${fora} não está no catálogo e não mexe no estoque` : ''}.`);
    (cliente ? fp.telefone : fp.cliente).focus();
  });

  fp.addEventListener('submit', async e => {
    e.preventDefault();
    const itens = lerItens();
    fp.cliente.classList.toggle('invalido', !fp.cliente.value.trim());
    if (!fp.cliente.value.trim()) { fp.cliente.focus(); avisar('Escreva o nome da cliente.', true); return; }
    if (!itens.length) { avisar('Coloque pelo menos um produto.', true); return; }
    const copia = JSON.stringify(ped.lista);
    const est = guardarEstoque();
    const novo = {
      id: ped.editando?.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      criado: ped.editando?.criado || new Date().toISOString(),
      data: fp.data.value || hojeISO(), cliente: fp.cliente.value.trim(), telefone: fp.telefone.value.trim(),
      status: fp.status.value, itens, obs: fp.obs.value.trim(), baixa: fp.baixa.checked,
    };
    if (ped.editando) { desfazerBaixa(ped.editando); ped.lista[ped.lista.indexOf(ped.editando)] = novo; }
    else ped.lista.push(novo);
    aplicarBaixa(novo);
    ped.mes = mesDe(novo.data);
    $('#ped-salvar').disabled = true;
    try {
      await salvarPedidos(est !== guardarEstoque());
      fecharPedido(); renderPedidos(); renderLista();
      avisar(est !== guardarEstoque() ? 'Pedido salvo e estoque atualizado' : 'Pedido salvo');
    } catch (_) {
      ped.lista = JSON.parse(copia); restaurarEstoque(est);
      ped.editando = ped.editando && ped.lista.find(x => x.id === ped.editando.id);
    } finally { $('#ped-salvar').disabled = false; }
  });

  $('#ped-excluir').addEventListener('click', async () => {
    const p = ped.editando; if (!p) return;
    const devolve = conta(p) && p.itens.some(i => typeof dados.produtos.find(x => x.id === i.produtoId)?.estoque === 'number');
    if (!confirm(`Excluir o pedido de ${p.cliente}?${devolve ? ' Os produtos voltam para o estoque.' : ''}`)) return;
    const copia = JSON.stringify(ped.lista), est = guardarEstoque();
    desfazerBaixa(p);
    ped.lista = ped.lista.filter(x => x !== p);
    try { await salvarPedidos(est !== guardarEstoque()); fecharPedido(); renderPedidos(); renderLista(); avisar('Pedido excluído'); }
    catch (_) { ped.lista = JSON.parse(copia); restaurarEstoque(est); ped.editando = ped.lista.find(x => x.id === p.id); }
  });

  /* ===================== Contato ===================== */
  function preencherConfig() {
    const f = $('#form-config');
    for (const k of ['nome', 'whatsapp', 'whatsappExibicao', 'cidade', 'instagram']) f[k].value = dados.config[k] || '';
    const b = dados.config.banner || {};
    f.bannerAtivo.checked = b.ativo !== false && !!b.titulo;
    f.bannerTitulo.value = b.titulo || '';
    f.bannerTexto.value = b.texto || '';
    f.bannerBotao.value = b.botao || '';
  }
  $('#form-config').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    const antes = JSON.parse(JSON.stringify(dados.config));
    f.whatsapp.value = f.whatsapp.value.replace(/\D/g, '');
    if (!f.reportValidity()) return;
    f.instagram.value = f.instagram.value.replace(/^@/, '').trim();
    for (const k of ['nome', 'whatsapp', 'whatsappExibicao', 'cidade', 'instagram']) dados.config[k] = f[k].value.trim();
    dados.config.banner = {
      ativo: f.bannerAtivo.checked,
      titulo: f.bannerTitulo.value.trim(),
      texto: f.bannerTexto.value.trim(),
      botao: f.bannerBotao.value.trim(),
    };
    try { await salvar('Atualiza contato e faixa'); avisar('Salvo'); }
    catch (_) { dados.config = antes; }
  });

  window.addEventListener('beforeunload', e => {
    if ($('#status').dataset.tipo === 'salvando') { e.preventDefault(); e.returnValue = ''; }
  });

  iniciar();
})();
