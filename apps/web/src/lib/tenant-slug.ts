/**
 * Identificação do tenant no navegador: ?empresa=slug na URL (persistido) ou,
 * em produção, o domínio (resolvido pela API). Útil para demonstrar o white label
 * com dois clientes no mesmo servidor.
 */
const KEY = 'atlas.tenant';

export function initTenantSlug(): string | null {
  const url = new URL(window.location.href);
  const fromUrl = url.searchParams.get('empresa');
  if (fromUrl) {
    localStorage.setItem(KEY, fromUrl);
    url.searchParams.delete('empresa');
    window.history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
  }
  return localStorage.getItem(KEY);
}

export function getTenantSlug(): string | null {
  return localStorage.getItem(KEY);
}

export function setTenantSlug(slug: string | null) {
  if (slug) localStorage.setItem(KEY, slug);
  else localStorage.removeItem(KEY);
}
