import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { get } from './api';
import { useAuth } from './auth';
import { getTenantSlug } from './tenant-slug';
import { useThemeMode } from './theme-mode';
import { setFavicon } from './theme';
import type { Branding } from './types';

/** Marca pública (antes do login): resolvida por ?empresa=slug, domínio ou tenant padrão. */
export function usePublicBranding() {
  const slug = getTenantSlug();
  return useQuery({
    queryKey: ['public-branding', slug],
    queryFn: () => get<Branding>('/public/tenant', { slug: slug ?? undefined }),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** Mantém tema, título da aba e favicon sincronizados com a marca do tenant. */
export function BrandingSync() {
  const { tenant, status } = useAuth();
  const pub = usePublicBranding();
  const { setBrand } = useThemeMode();
  const b: Branding | undefined = tenant ?? pub.data;

  useEffect(() => {
    if (!b) return;
    setBrand({ primary: b.primaryColor, accent: b.accentColor, defaultMode: b.themeMode });
    setFavicon(b.faviconUrl, b.primaryColor, b.accentColor);
  }, [b?.primaryColor, b?.accentColor, b?.themeMode, b?.faviconUrl, setBrand, b]);

  useEffect(() => {
    if (!b) return;
    document.title = status === 'authenticated' ? b.systemName : `Entrar · ${b.systemName}`;
  }, [b?.systemName, status, b]);

  return null;
}
