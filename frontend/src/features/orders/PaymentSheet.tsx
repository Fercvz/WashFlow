import clsx from 'clsx'
import { useQuery } from '@tanstack/react-query'
import { Banknote, Clock3, CreditCard, Gift, Package, QrCode, Repeat, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import { api, unwrap, type PaymentMethod } from '@/api/client'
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
  orderId,
}: {
  open: boolean
  onClose: () => void
  onPick: (method: PaymentMethod | 'later', benefitId?: string | null) => void
  orderId?: string | null
  total: number
  plate: string | null
  busy?: boolean
  allowLater?: boolean
}) {
  // Assinatura, pacote e lavagem grátis: aparecem só quando o cliente tem.
  const benefits = useQuery({
    queryKey: ['order-benefits', orderId],
    queryFn: () => unwrap(api.GET('/api/orders/{order_id}/benefits', { params: { path: { order_id: orderId ?? '' } } })),
    enabled: open && !!orderId,
  })
  const b = benefits.data
  const sub = b?.subscription
  const covered: { key: string; label: string; detail: string; icon: ReactNode; method: PaymentMethod; id: string | null; off?: string }[] = []
  if (sub)
    covered.push({
      key: 'sub',
      label: `Assinatura · ${sub.plan_name}`,
      detail: sub.washes_per_cycle ? `${sub.used_in_cycle} de ${sub.washes_per_cycle} lavagens no mês` : 'Lavagens ilimitadas',
      icon: <Repeat className="size-7" />,
      method: 'subscription',
      id: sub.id,
      off: sub.state === 'overdue' ? 'Mensalidade atrasada' : undefined,
    })
  for (const p of b?.packages ?? [])
    covered.push({ key: p.id, label: `Pacote · ${p.name}`, detail: `Restam ${p.balance} de ${p.quantity}`, icon: <Package className="size-7" />, method: 'package', id: p.id })
  if (b?.loyalty.enabled && b.loyalty.rewards_available > 0)
    covered.push({
      key: 'loyalty',
      label: `Lavagem grátis${b.loyalty.reward_name ? ` · ${b.loyalty.reward_name}` : ''}`,
      detail: `${b.loyalty.stamps} carimbos`,
      icon: <Gift className="size-7" />,
      method: 'loyalty',
      id: null,
    })
  return (
    <Sheet open={open} onClose={onClose} title="Como o cliente pagou?">
      <div className="mb-5 flex items-center justify-between rounded-2xl bg-slate-50 px-5 py-4">
        <PlateBadge plate={plate} />
        <div className="text-right">
          <p className="text-sm text-muted">Total</p>
          <p className="tabular text-3xl font-extrabold">{money(total)}</p>
        </div>
      </div>
      {covered.length > 0 && (
        <div className="mb-4 flex flex-col gap-2">
          {covered.map((c) => (
            <button
              key={c.key}
              disabled={busy || !!c.off}
              onClick={() => onPick(c.method, c.id)}
              className="flex h-[72px] items-center gap-4 rounded-2xl bg-emerald-50 px-4 text-left ring-1 ring-emerald-200 active:scale-[0.99] disabled:opacity-50"
            >
              <span className="text-ready">{c.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-bold">{c.label}</span>
                <span className="block text-sm text-slate-600">{c.off ?? c.detail}</span>
              </span>
              <span className="font-bold text-ready">Sem cobrança</span>
            </button>
          ))}
        </div>
      )}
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
