import { Check, Eraser } from 'lucide-react'
import { useState } from 'react'
import { dateBR, firstName, money } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { ChoicePills } from '@/shared/ui/ChoicePills'
import { Field } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { PRESENCE_LABELS, useWageActions, type Presence, type Wage } from './api'
import { wageAsBody, wageBody, wageForm, wageMissing, wageTotal } from './wages'

const PRESENCES = (['full', 'half', 'absent'] as Presence[]).map((value) => ({ value, label: PRESENCE_LABELS[value] }))

/** Lança ou corrige o dia de um funcionário. O valor é digitado e não depende do tempo trabalhado. */
export function WageSheet({ day, employeeId, name, wage, onClose }: { day: string; employeeId: string; name: string; wage: Wage | null; onClose: () => void }) {
  const [form, setForm] = useState(() => wageForm(wage))
  const { save, clear } = useWageActions()
  const toast = useToast()
  const total = wageTotal(form)
  const missing = wageMissing(form)
  const onError = (e: Error) => toast.error(e.message)
  const submit = () =>
    save.mutate(
      { day, employeeId, body: wageBody(form) },
      { onSuccess: () => (toast.success(`Dia de ${firstName(name)} salvo.`), onClose()), onError },
    )
  const erase = (old: Wage) =>
    clear.mutate(
      { day, employeeId },
      {
        onSuccess: () => {
          toast.success(`Dia de ${firstName(name)} limpo.`, () => save.mutate({ day, employeeId, body: wageAsBody(old) }, { onError }))
          onClose()
        },
        onError,
      },
    )
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${name} · ${dateBR(day)}`}
      footer={
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-600">{missing ?? 'Total do dia'}</span>
            <span className="tabular text-2xl font-extrabold">{money(Math.max(0, total))}</span>
          </div>
          <div className="flex gap-2">
            {wage && (
              <Button size="lg" variant="danger" icon={<Eraser className="size-5" />} onClick={() => erase(wage)} loading={clear.isPending}>
                Limpar
              </Button>
            )}
            <Button size="lg" className="flex-1" icon={<Check className="size-5" />} onClick={submit} loading={save.isPending} disabled={!!missing}>
              Salvar
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <ChoicePills row label="Veio trabalhar?" options={PRESENCES} value={form.presence ?? ('' as Presence)} onChange={(presence) => setForm({ ...form, presence })} />
        <Field label="Valor da diária (R$)" big inputMode="decimal" placeholder="0,00" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <div className="flex flex-col gap-3 rounded-2xl bg-slate-50 p-4">
          <Field label="Valor extra (R$)" inputMode="decimal" placeholder="0,00" value={form.extra} onChange={(e) => setForm({ ...form, extra: e.target.value })} />
          <Field
            label="O que é o valor extra?"
            maxLength={120}
            placeholder="Ex.: gorjeta, bônus, vale"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
          <ChoicePills
            row
            label="O valor extra"
            options={[
              { value: 'add', label: 'Soma' },
              { value: 'subtract', label: 'Desconta' },
            ]}
            value={form.extraKind}
            onChange={(extraKind) => setForm({ ...form, extraKind })}
          />
        </div>
        <ChoicePills
          row
          label="Pagamento"
          options={[
            { value: 'yes', label: 'Já paguei' },
            { value: 'no', label: 'A pagar' },
          ]}
          value={form.paid}
          onChange={(paid) => setForm({ ...form, paid })}
        />
      </div>
    </Sheet>
  )
}
