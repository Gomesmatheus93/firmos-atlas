import { NavLink, useLocation } from 'react-router-dom';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useAuth, useTenant } from '@/lib/auth';
import { visibleNav } from '@/lib/nav';
import { useAlerts } from '@/hooks/use-alerts';
import { Tooltip } from '@/components/ui/misc';
import { ROLE_LABELS } from '@atlas/shared';
import { cn } from '@/lib/utils';
import { BrandMark } from './brand-mark';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/** Nome do sistema com a última palavra na cor da marca (ex.: "Firmus **Atlas**"). */
function systemName(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name;
  const last = parts.pop();
  return (
    <>
      {parts.join(' ')} <span className="text-primary">{last}</span>
    </>
  );
}

export function SidebarContent({ collapsed = false, onNavigate, onToggle }: { collapsed?: boolean; onNavigate?: () => void; onToggle?: () => void }) {
  const tenant = useTenant();
  const { can, user } = useAuth();
  const { data: alerts } = useAlerts();
  const groups = visibleNav(tenant, (r) => can(r), user);
  // ativo calculado aqui (classe em texto): o Tooltip (Slot do Radix) não aceita className em função
  const { pathname } = useLocation();
  const isActiveRoute = (to: string) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`));

  return (
    <div className="flex h-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className={cn('flex h-16 shrink-0 items-center gap-3 px-5', collapsed && 'justify-center px-0')}>
        <BrandMark logoUrl={tenant.logoUrl} name={tenant.systemName} className="h-10 w-10 rounded-xl" />
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate font-display text-base font-extrabold leading-tight tracking-tight">{systemName(tenant.systemName)}</p>
            {tenant.tagline && <p className="truncate text-xs text-sidebar-muted">{tenant.tagline}</p>}
          </div>
        )}
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4 pt-4 scrollbar-thin" aria-label="Menu principal">
        {groups.map((g) => (
          <div key={g.label}>
            {!collapsed ? (
              <p className="mb-2 px-3 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-sidebar-muted/80">{g.label}</p>
            ) : (
              <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border" aria-hidden />
            )}
            <ul className="space-y-1">
              {g.items.map((item) => {
                const count = item.badgeKey ? (alerts?.counts[item.badgeKey] ?? 0) : 0;
                return (
                  <li key={item.to}>
                    <Tooltip content={item.label} side="right" disabled={!collapsed}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        onClick={onNavigate}
                        className={cn(
                            'group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            collapsed && 'justify-center px-0',
                            isActiveRoute(item.to)
                              ? 'bg-gradient-to-r from-primary to-brand-500 font-semibold text-primary-foreground shadow-md shadow-primary/25'
                              : 'text-sidebar-foreground/70 hover:bg-sidebar-foreground/[0.05] hover:text-sidebar-foreground',
                        )}
                      >
                        <item.icon className="h-[18px] w-[18px] shrink-0 opacity-75 transition-opacity group-hover:opacity-100 group-aria-[current=page]:opacity-100" aria-hidden />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                        {count > 0 &&
                          (collapsed ? (
                            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive ring-2 ring-sidebar" aria-label={`${count} pendências`} />
                          ) : (
                            <span className="ml-auto min-w-[22px] rounded-full bg-sidebar-foreground/[0.07] px-1.5 py-0.5 text-center text-[10.5px] font-semibold tabular-nums group-aria-[current=page]:bg-white/20 group-aria-[current=page]:text-white">
                              {count > 99 ? '99+' : count}
                            </span>
                          ))}
                      </NavLink>
                    </Tooltip>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-2 border-t border-sidebar-border p-3">
        {!collapsed && (
          <div className="flex items-center gap-3 rounded-xl bg-sidebar-foreground/[0.04] p-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-highlight text-xs font-bold text-white" aria-hidden>
              {initials(user?.name ?? '')}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-tight">{user?.name}</p>
              <p className="truncate text-xs text-sidebar-muted">{user ? ROLE_LABELS[user.role] : ''}</p>
            </div>
          </div>
        )}
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            className={cn(
              'flex h-9 w-full items-center gap-2 rounded-xl px-3 text-xs font-medium text-sidebar-muted transition-colors hover:bg-sidebar-foreground/[0.05] hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              collapsed && 'justify-center px-0',
            )}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          >
            {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" /> Recolher menu</>}
          </button>
        )}
        {!collapsed && tenant.showPoweredBy && (
          <p className="px-3 text-[10.5px] text-sidebar-muted">Powered by Firmus Atlas</p>
        )}
      </div>
    </div>
  );
}
