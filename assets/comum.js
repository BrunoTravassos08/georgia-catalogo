/* Funções usadas pelo site e pelo admin */
window.Comum = (() => {
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  function preco(v) {
    return typeof v === 'number' && !isNaN(v) ? moeda.format(v) : '';
  }

  function esc(t) {
    return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // Caminhos de imagem salvos no JSON são relativos à raiz do site.
  function img(caminho, base = '') {
    if (!caminho) return '';
    if (/^(https?:|data:|blob:)/.test(caminho)) return caminho;
    return base + caminho;
  }

  function linkZap(numero, texto) {
    const n = String(numero || '').replace(/\D/g, '');
    return 'https://wa.me/' + n + (texto ? '?text=' + encodeURIComponent(texto) : '');
  }

  function slug(t) {
    return String(t || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      .slice(0, 48) || 'produto';
  }

  function semAcento(t) {
    return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  // Menor preço do produto, considerando os tamanhos com preço próprio
  function precoBase(p) {
    const precos = [p.preco, ...(p.tamanhos || []).map(t => t.preco)].filter(v => typeof v === 'number');
    return precos.length ? Math.min(...precos) : null;
  }

  // Sacola guardada no navegador da cliente: [{ id, tam, qtd }]
  const CHAVE_SACOLA = 'georgia-sacola';
  function lerSacola() {
    try { const v = JSON.parse(localStorage.getItem(CHAVE_SACOLA) || '[]'); return Array.isArray(v) ? v : []; }
    catch (_) { return []; }
  }
  function salvarSacola(itens) {
    try { localStorage.setItem(CHAVE_SACOLA, JSON.stringify(itens)); } catch (_) {}
  }
  function contarSacola(itens = lerSacola()) {
    return itens.reduce((n, i) => n + (i.qtd || 0), 0);
  }
  // Mostra o número de itens nos botões de sacola da página
  function marcarSacola(n = contarSacola()) {
    document.querySelectorAll('.sacola-num').forEach(b => { b.textContent = n; b.hidden = !n; });
  }

  return { preco, esc, img, linkZap, slug, semAcento, precoBase, lerSacola, salvarSacola, contarSacola, marcarSacola };
})();
