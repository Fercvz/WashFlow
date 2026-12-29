import clsx from 'clsx'
import { Check, PenLine } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Field } from '@/shared/ui/primitives'
import { otherMissing, type OtherService } from './draft'

/** "Outros": serviço que não está no catálogo. Um toque abre os campos, outro desmarca. */
export function OtherCard({
  other,
  onChange,
  title = 'Outros',
  ready = 'Somado ao total',
}: {
  other: OtherService | null
  onChange: (other: OtherService | null) => void
  title?: string
  ready?: string // o que dizer quando o nome e o valor já estão preenchidos
}) {
  // Ao marcar, sobe a tela para os campos não ficarem atrás da barra do total.
  const box = useRef<HTMLElement>(null)
  const justOpened = !!other && !other.name && !other.price
  useEffect(() => {
    if (justOpened) box.current?.scrollIntoView({ block: 'center' })
  }, [justOpened])
  return (
    <section ref={box} className={clsx('rounded-2xl bg-white shadow-sm', other ? 'ring-2 ring-brand-600' : 'ring-1 ring-slate-900/[0.06]')}>
      <button
        type="button"
        onClick={() => onChange(other ? null : { name: '', price: '' })}
        aria-pressed={!!other}
        className={clsx(
          'flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left transition active:scale-[0.98]',
          other ? 'rounded-t-xl bg-brand-600 text-white' : 'rounded-2xl',
        )}
      >
        {other ? <Check className="size-6 shrink-0" strokeWidth={3} /> : <PenLine className="size-6 shrink-0 text-slate-400" />}
        <span className="min-w-0 flex-1">
          <span className="block text-lg leading-tight font-bold">{title}</span>
          <span className={clsx('block text-sm font-semibold', other ? 'text-white/90' : 'text-muted')}>
            {other ? otherMissing(other) || ready : 'Escreva o serviço e o valor'}
          </span>
        </span>
      </button>
      {other && (
        <div className="grid gap-3 p-4 sm:grid-cols-[1fr_12rem]">
          <Field
            label="Qual serviço?"
            big
            autoFocus={!other.name}
            maxLength={80}
            autoComplete="off"
            autoCapitalize="sentences"
            placeholder="Ex.: Lavar tapete"
            value={other.name}
            onChange={(e) => onChange({ ...other, name: e.target.value })}
          />
          <Field
            label="Valor (R$)"
            big
            inputMode="decimal"
            maxLength={10}
            autoComplete="off"
            placeholder="0,00"
            value={other.price}
            onChange={(e) => onChange({ ...other, price: e.target.value })}
          />
        </div>
      )}
    </section>
  )
}

/** Um ou mais serviços digitados. Com todos preenchidos, aparece o botão para somar mais um. */
export function OtherList({ others, onChange }: { others: OtherService[]; onChange: (others: OtherService[]) => void }) {
  const slots: (OtherService | null)[] = others.some(otherMissing) ? others : [...others, null]
  return slots.map((other, i) => (
    <OtherCard
      key={i}
      other={other}
      title={!other && i > 0 ? 'Mais um serviço' : 'Outros'}
      onChange={(next) => onChange(next ? [...others.slice(0, i), next, ...others.slice(i + 1)] : others.filter((_, x) => x !== i))}
    />
  ))
}
