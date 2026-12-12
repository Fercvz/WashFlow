import clsx from 'clsx'
import { ChevronDown, LogOut, Menu, MonitorSmartphone, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { isOwner, useLogout, useMe } from '@/features/auth/useMe'
import { Logo } from '@/shared/ui/primitives'
import { PushButton } from '@/features/notifications/PushButton'
import { activeSection, currentTab, navFor, tabHref, type NavSection } from './nav'

/**
 * Menu do celular (☰): primeiro as áreas; tocar numa área que tem sub-opções abre a lista dela
 * logo abaixo, e tocar na sub-opção leva direto para ela.
 */
function MobileMenu({ nav, open, onClose }: { nav: NavSection[]; open: boolean; onClose: () => void }) {
  const { data: me } = useMe()
  const logout = useLogout()
  const { pathname, search } = useLocation()
  const active = activeSection(nav, pathname)
  const [expanded, setExpanded] = useState<string | null>(null)
  // Ao abrir, já mostra as sub-opções da área em que a pessoa está.
  useEffect(() => {
    if (open) setExpanded(active?.tabs?.length ? active.to : null)
  }, [open, active])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  // Mantém o menu montado durante a animação de saída.
  const [visible, setVisible] = useState(open)
  useEffect(() => {
    if (open) setVisible(true)
  }, [open])
  if (!open && !visible) return null
  const aba = new URLSearchParams(search).get('aba')

  return (
    <div className={clsx('fixed inset-0 z-50', !open && 'pointer-events-none')} role="dialog" aria-modal="true" aria-label="Menu" aria-hidden={!open}>
      <button
        className={clsx('absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]', open ? 'animate-fade-in' : 'animate-fade-out')}
        onClick={onClose}
        aria-label="Fechar menu"
      />
      <nav
        onAnimationEnd={() => !open && setVisible(false)}
        className={clsx(
          'absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col overflow-y-auto bg-white pb-[env(safe-area-inset-bottom)] shadow-float',
          open ? 'animate-drawer-in' : 'animate-drawer-out',
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
          <Logo />
          <button onClick={onClose} className="grid size-11 place-items-center rounded-xl text-slate-500" aria-label="Fechar menu">
            <X className="size-6" />
          </button>
        </div>
        <ul className="flex flex-col gap-0.5 p-2">
          {nav.map((section) => {
            const Icon = section.icon
            const isActive = active?.to === section.to
            const hasTabs = (section.tabs?.length ?? 0) > 1
            const isOpen = expanded === section.to
            const rowClass = clsx(
              'flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-lg font-semibold',
              isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-700 active:bg-slate-50',
            )
            return (
              <li key={section.to}>
                {hasTabs ? (
                  <button className={rowClass} onClick={() => setExpanded(isOpen ? null : section.to)} aria-expanded={isOpen}>
                    <Icon className="size-6 shrink-0" /> <span className="flex-1">{section.label}</span>
                    <ChevronDown className={clsx('size-5 text-slate-400 transition', isOpen && 'rotate-180')} />
                  </button>
                ) : (
                  <Link to={section.to} onClick={onClose} className={rowClass}>
                    <Icon className="size-6 shrink-0" /> {section.label}
                  </Link>
                )}
                {hasTabs && isOpen && (
                  <ul className="mb-1 ml-6 flex flex-col border-l-2 border-line pl-3">
                    {section.tabs!.map((t) => {
                      const on = isActive && currentTab(section.tabs!, aba).slug === t.slug
                      return (
                        <li key={t.slug}>
                          <Link
                            to={tabHref(section, t)}
                            onClick={onClose}
                            className={clsx(
                              'flex h-10 items-center rounded-lg px-3 text-base font-medium',
                              on ? 'bg-slate-900 font-semibold text-white' : 'text-slate-600 active:bg-slate-50',
                            )}
                          >
                            {t.label}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
        <div className="mt-auto flex flex-col gap-2 border-t border-line p-2">
          <Link to="/patio" onClick={onClose} className="flex h-12 items-center gap-3 rounded-xl bg-slate-900 px-3 text-lg font-semibold text-white">
            <MonitorSmartphone className="size-6" /> Abrir modo pátio
          </Link>
          <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-2">
            <span className="grid size-10 place-items-center rounded-full bg-brand-600 font-bold text-white">{me?.name.slice(0, 1)}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{me?.name}</p>
              <p className="truncate text-xs text-muted">{me?.tenant.name}</p>
            </div>
            <button onClick={() => logout.mutate()} className="flex h-11 items-center gap-2 rounded-xl px-3 font-semibold text-slate-600 hover:bg-white">
              <LogOut className="size-5" /> Sair
            </button>
          </div>
        </div>
      </nav>
    </div>
  )
}

/** Painel do dono e do atendente: o mesmo menu ☰ no celular e no computador. */
export function PanelShell() {
  const { data: me } = useMe()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  // Indicadores e campanhas são do dono; algumas sub-opções de Ajustes também.
  const nav = navFor(isOwner(me))
  const active = activeSection(nav, pathname)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-2 lg:px-6">
          <button
            onClick={() => setMenuOpen(true)}
            className="flex h-12 min-w-0 items-center gap-2 rounded-xl px-3 font-semibold text-slate-700 hover:bg-slate-50 active:bg-slate-100"
            aria-label="Abrir menu"
            aria-expanded={menuOpen}
          >
            <Menu className="size-6 shrink-0" />
            {/* Na tela inicial (Hoje) o ☰ fica sozinho: a saudação já diz onde a pessoa está. */}
            {!active?.end && <span className="truncate text-lg">{active?.label ?? 'Menu'}</span>}
          </button>
          <span className="hidden truncate text-sm font-semibold text-slate-400 md:block">· {me?.tenant.name}</span>
          <div className="ml-auto flex items-center gap-1">
            <NavLink to="/patio" className="grid size-11 place-items-center rounded-xl text-slate-600 hover:bg-slate-50" aria-label="Modo pátio" title="Abrir modo pátio">
              <MonitorSmartphone className="size-5" />
            </NavLink>
            <PushButton />
          </div>
        </div>
      </header>

      {/* Espaço embaixo para o botão de ação fixo no rodapé não cobrir o fim da página. */}
      <main className="min-w-0 pb-32">
        <Outlet />
      </main>

      <MobileMenu nav={nav} open={menuOpen} onClose={closeMenu} />
    </div>
  )
}
