import clsx from 'clsx'
import { BarChart3, CalendarDays, ClipboardList, Crown, Home, LogOut, MonitorSmartphone, Settings, Users } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { isOwner, useLogout, useMe } from '@/features/auth/useMe'
import { Logo } from '@/shared/ui/primitives'
import { PushButton } from '@/features/notifications/PushButton'

const NAV = [
  { to: '/painel', label: 'Hoje', icon: Home, end: true },
  { to: '/painel/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/painel/ordens', label: 'Ordens', icon: ClipboardList },
  { to: '/painel/clientes', label: 'Clientes', icon: Users },
  { to: '/painel/clube', label: 'Clube', icon: Crown },
  { to: '/painel/numeros', label: 'Números', icon: BarChart3, ownerOnly: true },
  { to: '/painel/ajustes', label: 'Ajustes', icon: Settings },
]

/** Painel do dono e do atendente: barra lateral no computador, menu fixo embaixo no celular. */
export function PanelShell() {
  const { data: me } = useMe()
  const logout = useLogout()
  // Indicadores e campanhas são do dono.
  const nav = NAV.filter((n) => !n.ownerOnly || isOwner(me))
  return (
    <div className="min-h-full lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-white px-4 py-6 lg:flex">
        <div className="px-2">
          <Logo />
          <p className="mt-3 truncate text-sm font-semibold text-slate-500">{me?.tenant.name}</p>
        </div>
        <nav className="mt-8 flex flex-col gap-1">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                clsx(
                  'flex h-12 items-center gap-3 rounded-xl px-3 font-semibold transition',
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50',
                )
              }
            >
              <Icon className="size-5" /> {label}
            </NavLink>
          ))}
          <NavLink to="/patio" className="mt-4 flex h-12 items-center gap-3 rounded-xl bg-slate-900 px-3 font-semibold text-white hover:bg-slate-800">
            <MonitorSmartphone className="size-5" /> Abrir modo pátio
          </NavLink>
        </nav>
        <div className="mt-auto flex items-center gap-3 rounded-2xl bg-slate-50 p-3">
          <span className="grid size-10 place-items-center rounded-full bg-brand-600 font-bold text-white">{me?.name.slice(0, 1)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{me?.name}</p>
            <p className="text-xs text-muted">{me?.role === 'owner' ? 'Dono' : 'Atendente'}</p>
          </div>
          <PushButton />
          <button onClick={() => logout.mutate()} className="grid size-10 place-items-center rounded-xl text-slate-500 hover:bg-white" aria-label="Sair">
            <LogOut className="size-5" />
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-white/90 px-4 backdrop-blur lg:hidden">
        <Logo />
        <div className="flex items-center gap-1">
          <NavLink to="/patio" className="grid size-11 place-items-center rounded-xl text-slate-600" aria-label="Modo pátio">
            <MonitorSmartphone className="size-5" />
          </NavLink>
          <PushButton />
          <button onClick={() => logout.mutate()} className="grid size-11 place-items-center rounded-xl text-slate-600" aria-label="Sair">
            <LogOut className="size-5" />
          </button>
        </div>
      </header>

      <main className="min-w-0 pb-24 lg:pb-0">
        <Outlet />
      </main>

      <nav
        style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              clsx('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold sm:text-xs', isActive ? 'text-brand-600' : 'text-slate-500')
            }
          >
            <Icon className="size-6" /> {label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
