import { LayoutDashboard, LogOut, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { isStaff, useLogout, useMe } from '@/features/auth/useMe'
import { PushButton } from '@/features/notifications/PushButton'
import { Logo } from '@/shared/ui/primitives'

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}

/** Moldura do modo pátio: barra superior simples e aviso grande quando a internet cai. */
export function TabletShell() {
  const { data: me } = useMe()
  const logout = useLogout()
  const online = useOnline()

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 flex h-[68px] items-center gap-2 border-b border-white/60 bg-white/85 px-4 sm:gap-4 sm:px-5 backdrop-blur-md">
        <Link to="/patio" aria-label="Início">
          <Logo />
        </Link>
        <span className="hidden truncate text-lg font-semibold text-slate-500 md:block">{me?.tenant.name}</span>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <PushButton />
          {isStaff(me) && (
            <Link to="/painel" className="grid size-12 place-items-center rounded-xl text-slate-500 hover:bg-slate-100" aria-label="Painel">
              <LayoutDashboard className="size-6" />
            </Link>
          )}
          <button
            onClick={() => logout.mutate()}
            className="grid size-12 place-items-center rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Sair"
          >
            <LogOut className="size-6" />
          </button>
        </div>
      </header>
      {!online && (
        <div className="sticky top-[68px] z-20 flex items-center justify-center gap-3 bg-red-600 px-4 py-3 text-lg font-bold text-white">
          <WifiOff className="size-6" /> Sem internet. O que está na tela não se perde; aguarde a conexão voltar.
        </div>
      )}
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  )
}
