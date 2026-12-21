import { NavLink } from 'react-router-dom';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useAuth, useTenant } from '@/lib/auth';
import { visibleNav } from '@/lib/nav';
import { useAlerts } from '@/hooks/use-alerts';
import { Tooltip } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import { BrandMark } from './brand-mark';

export function SidebarContent({ collapsed = false, onNavigate, onToggle }: { collapsed?: boolean; onNavigate?: () => void; onToggle?: () => void }) {
  const tenant = useTenant();
  const { can } = useAuth();
  const { data: alerts } = useAlerts();
  const groups = visibleNav(tenant, (r) => can(r));

  return (
    <div className="flex h-full flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className={cn('flex h-16 shrink-0 items-center gap-3 border-b border-sidebar-border px-4', collapsed && 'justify-center px-0')}>
        <BrandMark logoUrl={tenant.logoUrl} name={tenant.systemName} />
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold leading-tight">{tenant.systemName}</p>
            {tenant.tagline && <p className="truncate text-xs text-sidebar-muted">{tenant.tagline}</p>}
          </div>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3 scrollbar-thin" aria-label="Menu principal">
        {groups.map((g) => (
          <div key={g.label}>
            {!collapsed ? (
              <p className="mb-1.5 px-3 text-[11px] font-medium uppercase tracking-[0.06em] text-sidebar-muted">{g.label}</p>
            ) : (
              <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border" aria-hidden />
            )}
            <ul className="space-y-0.5">
              {g.items.map((item) => {
                const count = item.badgeKey ? (alerts?.counts[item.badgeKey] ?? 0) : 0;
                return (
                  <li key={item.to}>
                    <Tooltip content={item.label} side="right" disabled={!collapsed}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        onClick={onNavigate}
                        className={({ isActive }) =>
                          cn(
                            'group relative flex h-9 items-center gap-3 rounded-lg px-3 text-[13.5px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            collapsed && 'justify-center px-0',
                            isActive
                              ? 'bg-sidebar-active/10 text-sidebar-active-foreground before:absolute before:inset-y-2 before:-left-3 before:w-[3px] before:rounded-r-full before:bg-sidebar-active dark:bg-sidebar-active/15'
                              : 'text-sidebar-foreground/75 hover:bg-sidebar-foreground/[0.05] hover:text-sidebar-foreground',
                          )
                        }
                      >
                        <item.icon className="h-[18px] w-[18px] shrink-0 opacity-80 group-aria-[current=page]:opacity-100" aria-hidden />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                        {count > 0 &&
                          (collapsed ? (
                            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-highlight ring-2 ring-sidebar" aria-label={`${count} pendências`} />
                          ) : (
                            <span className="ml-auto rounded-full bg-sidebar-foreground/[0.08] px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums group-aria-[current=page]:bg-sidebar-active/15">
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

      <div className="shrink-0 border-t border-sidebar-border p-3">
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            className={cn(
              'flex h-8 w-full items-center gap-2 rounded-lg px-3 text-xs text-sidebar-muted transition-colors hover:bg-sidebar-foreground/[0.05] hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              collapsed && 'justify-center px-0',
            )}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          >
            {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" /> Recolher menu</>}
          </button>
        )}
        {!collapsed && tenant.showPoweredBy && (
          <p className="mt-2 px-3 text-[10.5px] text-sidebar-muted">Powered by Firmus Atlas</p>
        )}
      </div>
    </div>
  );
}
