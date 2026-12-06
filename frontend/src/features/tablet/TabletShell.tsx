import { LayoutDashboard, LogOut, Wifi, WifiOff } from 'lucide-react'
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

function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20_000)
    return () => clearInterval(t)
  }, [])
  return <span className="tabular">{now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
}

/** Moldura do modo pátio: barra superior simples e aviso grande quando a internet cai. */
export function TabletShell() {
  const { data: me } = useMe()
  const logout = useLogout()
  const online = useOnline()

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 flex h-[68px] items-center gap-4 border-b border-white/60 bg-white/85 px-5 backdrop-blur-md">
        <Link to="/patio" aria-label="Início">
          <Logo />
        </Link>
        <span className="hidden truncate text-lg font-semibold text-slate-500 md:block">{me?.tenant.name}</span>
        <div className="ml-auto flex items-center gap-2">
          <span className="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-lg font-bold">
            {online ? <Wifi className="size-5 text-ready" /> : <WifiOff className="size-5 text-red-600" />}
            <Clock />
          </span>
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
