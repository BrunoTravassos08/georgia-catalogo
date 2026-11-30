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

  return { preco, esc, img, linkZap, slug, semAcento, precoBase };
})();
