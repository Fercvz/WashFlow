import clsx from 'clsx'
import { Banknote, Clock3, CreditCard, QrCode, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import type { PaymentMethod } from '@/api/client'
import { money } from '@/lib/format'
import { PlateBadge } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'

type Choice = { method: PaymentMethod | 'later'; label: string; icon: ReactNode; tone: string }

const CHOICES: Choice[] = [
  { method: 'pix', label: 'Pix', icon: <QrCode className="size-8" />, tone: 'text-teal-600 bg-teal-50' },
  { method: 'debit', label: 'Débito', icon: <CreditCard className="size-8" />, tone: 'text-brand-600 bg-brand-50' },
  { method: 'credit', label: 'Crédito', icon: <Wallet className="size-8" />, tone: 'text-violet-600 bg-violet-50' },
  { method: 'cash', label: 'Dinheiro', icon: <Banknote className="size-8" />, tone: 'text-emerald-600 bg-emerald-50' },
]

/** Na retirada: um toque na forma de pagamento finaliza a OS. */
export function PaymentSheet({
  open,
  onClose,
  onPick,
  total,
  plate,
  busy,
  allowLater = true,
}: {
  open: boolean
  onClose: () => void
  onPick: (method: PaymentMethod | 'later') => void
  total: number
  plate: string | null
  busy?: boolean
  allowLater?: boolean
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Como o cliente pagou?">
      <div className="mb-5 flex items-center justify-between rounded-2xl bg-slate-50 px-5 py-4">
        <PlateBadge plate={plate} />
        <div className="text-right">
          <p className="text-sm text-muted">Total</p>
          <p className="tabular text-3xl font-extrabold">{money(total)}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {CHOICES.map((c) => (
          <button
            key={c.method}
            disabled={busy}
            onClick={() => onPick(c.method)}
            className="flex h-32 flex-col items-center justify-center gap-3 rounded-2xl bg-white text-lg font-bold ring-1 ring-line transition hover:ring-brand-300 active:scale-[0.98] disabled:opacity-50"
          >
            <span className={clsx('grid size-14 place-items-center rounded-2xl', c.tone)}>{c.icon}</span>
            {c.label}
          </button>
        ))}
      </div>
      {allowLater && (
        <button
          disabled={busy}
          onClick={() => onPick('later')}
          className="mt-3 flex h-16 w-full items-center justify-center gap-3 rounded-2xl bg-orange-50 text-lg font-bold text-orange-700 ring-1 ring-orange-200 active:scale-[0.99] disabled:opacity-50"
        >
          <Clock3 className="size-6" /> Pagar depois (fica em A receber)
        </button>
      )}
      <p className="mt-4 text-center text-sm text-muted">O pagamento é feito na maquininha; aqui você só registra a forma.</p>
    </Sheet>
  )
}
