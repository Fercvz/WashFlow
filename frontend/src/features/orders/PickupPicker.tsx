import clsx from 'clsx'
import { Clock } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/shared/ui/Button'
import { Pill } from '@/shared/ui/ChoicePills'
import { Field } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import type { Order } from '@/api/client'
import { useOrderActions } from './api'
import { dayInput, fromInputs, pickupLabel, pickupLeft, pickupSlots, showsPickup, timeInput } from './pickup'

/** Hora que o cliente vem buscar: um toque escolhe, outro toque desmarca. */
export function PickupPicker({ value, onChange }: { value: string | null; onChange: (iso: string | null) => void }) {
  const [now] = useState(() => new Date())
  const slots = pickupSlots(now)
  const isSlot = (iso: string | null) => !!iso && slots.some((s) => s.toISOString() === new Date(iso).toISOString())
  const custom = !!value && !isSlot(value)
  const [other, setOther] = useState(custom)
  const [day, setDay] = useState(() => dayInput(custom ? new Date(value) : now))
  const [time, setTime] = useState(() => (custom ? timeInput(new Date(value)) : ''))
  const type = (d: string, t: string) => {
    setDay(d)
    setTime(t)
    onChange(fromInputs(d, t))
  }
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label="Horário de retirada" className="grid grid-cols-4 gap-2 sm:grid-cols-6">
        {slots.map((s) => {
          const iso = s.toISOString()
          const on = !other && !!value && new Date(value).toISOString() === iso
          return (
            <Pill
              key={iso}
              on={on}
              className="tabular min-h-14 !gap-0.5 !px-0.5 text-base sm:text-lg"
              onClick={() => {
                setOther(false)
                onChange(on ? null : iso)
              }}
            >
              {timeInput(s)}
            </Pill>
          )
        })}
        <Pill
          on={other}
          className="min-h-14 !gap-0.5 !px-0.5 sm:text-lg"
          onClick={() => {
            setOther(!other)
            onChange(other ? null : fromInputs(day, time))
          }}
        >
          Outro
        </Pill>
      </div>
      {other && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Dia" type="date" min={dayInput(now)} value={day} onChange={(e) => type(e.target.value, time)} />
          <Field label="Hora" type="time" value={time} onChange={(e) => type(day, e.target.value)} />
        </div>
      )}
      {other && value && new Date(value) < now && <p className="font-semibold text-amber-800">Esse horário já passou. Confira o dia e a hora.</p>}
    </div>
  )
}

/** "Retirada 15:30 · em 40 min" no cartão do pátio; na última meia hora fica laranja. */
export function PickupLine({ order: o, now }: { order: Pick<Order, 'pickup_at' | 'status'>; now: Date }) {
  if (!o.pickup_at || !showsPickup(o)) return null
  const left = pickupLeft(o.pickup_at, now)
  const washing = o.status !== 'ready' // pronto: já não há pressa, basta a hora
  const soon = washing && left.soon
  return (
    <span className={clsx('flex min-w-0 items-center gap-1.5 text-sm', soon ? 'font-bold text-amber-700' : 'text-ink')}>
      <Clock className={clsx('size-4 shrink-0', !soon && 'text-brand-500')} />
      {/* No celular estreito o tempo que falta desce para a linha de baixo, sem cortar. */}
      <span className="tabular flex min-w-0 flex-wrap gap-x-1.5">
        <span className="font-bold">Retirada {pickupLabel(o.pickup_at, now)}</span>
        {washing && left.text && <span className={clsx('whitespace-nowrap', !soon && 'text-muted')}>{left.text}</span>}
      </span>
    </span>
  )
}

/** O cliente ligou e mudou a hora: altera na OS. Montar só quando abrir, para começar do valor atual. */
export function PickupSheet({ order, onClose }: { order: Order; onClose: () => void }) {
  const actions = useOrderActions()
  const toast = useToast()
  const [value, setValue] = useState<string | null>(order.pickup_at)
  const save = () =>
    actions.pickup.mutate({ id: order.id, version: order.version, pickup_at: value }, { onSuccess: onClose, onError: (e) => toast.error(e.message) })
  return (
    <Sheet
      open
      onClose={onClose}
      title="Horário de retirada"
      footer={
        <Button block size="lg" loading={actions.pickup.isPending} onClick={save}>
          {value ? 'Salvar' : 'Salvar sem horário'}
        </Button>
      }
    >
      <PickupPicker value={value} onChange={setValue} />
    </Sheet>
  )
}
