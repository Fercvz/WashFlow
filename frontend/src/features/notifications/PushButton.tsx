import clsx from 'clsx'
import { Bell, BellRing } from 'lucide-react'
import { useToast } from '@/shared/ui/Toast'
import { usePush } from './usePush'

/** Sininho da barra superior: liga e desliga os avisos neste aparelho. */
export function PushButton() {
  const push = usePush()
  const toast = useToast()
  if (!push.available) return null
  const toggle = () =>
    (push.active ? push.disable() : push.enable())
      .then(() => toast.success(push.active ? 'Avisos desligados neste aparelho.' : 'Pronto! Este aparelho vai receber os avisos.'))
      .catch((e: Error) => toast.error(e.message || 'Não foi possível ativar os avisos.'))
  return (
    <button
      onClick={toggle}
      disabled={push.busy}
      aria-label={push.active ? 'Desligar avisos' : 'Ligar avisos'}
      title={push.active ? 'Avisos ligados' : 'Ligar avisos neste aparelho'}
      className={clsx(
        'relative grid size-12 place-items-center rounded-xl hover:bg-slate-100',
        push.active ? 'text-brand-600' : 'text-slate-500',
      )}
    >
      {push.active ? <BellRing className="size-6" /> : <Bell className="size-6" />}
      {!push.active && <span className="absolute top-2.5 right-2.5 size-2.5 rounded-full bg-brand-500 ring-2 ring-white" />}
    </button>
  )
}
