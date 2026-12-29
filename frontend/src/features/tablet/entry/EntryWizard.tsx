import clsx from 'clsx'
import { ArrowLeft, ArrowRight, CalendarCheck, Check, ChevronRight, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { newKey, type ItemIn } from '@/api/client'
import { useCatalog, useEmployees, useOrderActions } from '@/features/orders/api'
import { PickupPicker } from '@/features/orders/PickupPicker'
import { useUploads } from '@/features/orders/uploads'
import { useAppointment } from '@/features/scheduling/api'
import { clock, money } from '@/lib/format'
import { cleanPlate } from '@/lib/plate'
import { Button } from '@/shared/ui/Button'
import { List } from '@/shared/ui/Layout'
import { PageLoader } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'
import { emptyDraft, maskPhone, offeredFor, otherCents, plateStepMissing, registering, serviceItems, servicesReady, toggleService, vehicleTypeOf, type Draft } from './draft'
import { StepPhotos } from './StepPhotos'
import { StepPlate } from './StepPlate'
import { StepServices } from './StepServices'

const STEPS = ['Placa', 'Serviços', 'Fotos', 'Retirada e atendente']

/** Entrada do carro em 4 telas. O último toque (quem atende) já salva a OS. */
export function EntryWizard() {
  const navigate = useNavigate()
  const toast = useToast()
  const catalog = useCatalog()
  const employees = useEmployees()
  const actions = useOrderActions()
  const uploads = useUploads()
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const key = useRef(newKey()) // a mesma chave em reenvios: nunca duas OS
  const set = useCallback((fn: (d: Draft) => Draft) => setDraft(fn), [])
  // Cada tela da entrada abre no topo (fotos e vídeo primeiro, sem precisar rolar).
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [step])
  // "Chegou" no agendamento: a entrada já vem preenchida com o que o cliente informou.
  const [params] = useSearchParams()
  const appointmentId = params.get('agendamento')
  const appointment = useAppointment(appointmentId)
  const prefilled = useRef(false)
  useEffect(() => {
    const a = appointment.data
    if (!a || prefilled.current) return
    prefilled.current = true
    setDraft((d) => ({
      ...d,
      plate: a.plate ? cleanPlate(a.plate) : '',
      vehicle: { ...d.vehicle, vehicle_type_id: a.vehicle_type_id, model: a.vehicle_model ?? '' },
      customer: { ...d.customer, name: a.customer_name, whatsapp: maskPhone(a.whatsapp.replace(/^55/, '')), email: a.email ?? '' },
      services: a.items.map((i) => i.service_id),
    }))
  }, [appointment.data])

  const typeId = vehicleTypeOf(draft)
  const total = useMemo(() => {
    if (!catalog.data) return 0
    const services = draft.services.reduce(
      (sum, id) => sum + (catalog.data.services.find((s) => s.id === id)?.prices[typeId] ?? 0),
      0,
    )
    const products = Object.entries(draft.products).reduce(
      (sum, [id, q]) => sum + (catalog.data.products.find((p) => p.id === id)?.price_cents ?? 0) * q,
      0,
    )
    return services + products + draft.others.reduce((sum, o) => sum + otherCents(o), 0)
  }, [catalog.data, draft.services, draft.others, draft.products, typeId])

  if (catalog.isLoading || employees.isLoading || !catalog.data) return <PageLoader />

  const missing = plateStepMissing(draft)
  const services = offeredFor(draft.services, catalog.data.services, typeId)
  const canNext = step === 0 ? missing.length === 0 : step === 1 ? servicesReady(services, draft.others, catalog.data.services) : true

  const submit = async (employeeId: string) => {
    const items: ItemIn[] = [
      ...serviceItems(services, draft.others),
      ...Object.entries(draft.products)
        .filter(([, q]) => q > 0)
        .map(([id, q]) => ({ kind: 'product' as const, product_id: id, quantity: q })),
    ]
    const base = {
      idempotency_key: key.current,
      items,
      employee_id: employeeId,
      notes: draft.notes || null,
      belongings: draft.belongings || null,
      key_tag: draft.key_tag || null,
      pickup_at: draft.pickupAt,
      appointment_id: appointment.data?.id ?? null,
      walk_in: draft.walkIn,
      referral_code: registering(draft) ? draft.referral || null : null,
    }
    const customer = registering(draft) ? { ...draft.customer, gender: draft.customer.gender || null } : null
    const body = draft.card
      ? { ...base, vehicle_id: draft.card.vehicle.id, customer }
      : {
          ...base,
          customer,
          vehicle: {
            plate: draft.noPlate ? null : draft.plate,
            no_plate: draft.noPlate,
            ...draft.vehicle,
          },
        }
    try {
      const order = await actions.create.mutateAsync(body)
      if (draft.photos.length) {
        uploads.enqueue(
          order.id,
          draft.photos.map((p) => ({ blob: p.blob, fileName: p.fileName, angle: p.angle, actor: employeeId, preview: p.preview })),
        )
      }
      for (const d of draft.damages) {
        await actions.addDamage.mutateAsync({ id: order.id, x: d.x, y: d.y, description: d.description, acting_employee_id: employeeId })
      }
      toast.success(`OS ${order.number} aberta: ${order.plate} · ${order.vehicle_model}.`)
      // O carro que acabou de entrar fica na fila: abre o pátio nessa aba.
      navigate('/patio', { replace: true, state: { lane: 'queue' } })
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-68px)] flex-col">
      <div className="sticky top-[68px] z-20 border-b border-line bg-surface/95 px-4 py-1.5 backdrop-blur sm:px-5 sm:py-2 lg:px-8">
        <div className="mx-auto flex max-w-[1400px] items-center gap-3 sm:gap-4">
          <button
            onClick={() => navigate('/patio')}
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-slate-500 ring-1 ring-line"
            aria-label="Cancelar entrada"
          >
            <X className="size-5" />
          </button>
          <ol className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
            {STEPS.map((label, i) => (
              <li key={label} className="flex flex-1 items-center gap-1.5 last:flex-none sm:gap-2">
                <span
                  className={clsx(
                    'grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold transition',
                    i < step ? 'bg-done text-white' : i === step ? 'bg-brand-600 text-white ring-[3px] ring-brand-100' : 'bg-slate-200 text-slate-500',
                  )}
                >
                  {i < step ? <Check className="size-4" strokeWidth={3} /> : i + 1}
                </span>
                <span className={clsx('hidden font-semibold md:block', i === step ? 'text-ink' : 'text-slate-400')}>{label}</span>
                {i < STEPS.length - 1 && <span className={clsx('h-0.5 flex-1 rounded', i < step ? 'bg-done' : 'bg-slate-200')} />}
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 sm:px-5 sm:py-6 lg:px-8">
        {appointment.data && (
          <p className="mb-5 flex items-center gap-2 rounded-2xl bg-brand-50 px-4 py-3 text-lg font-semibold text-brand-800">
            <CalendarCheck className="size-6" /> Agendamento de {appointment.data.customer_name} às {clock(appointment.data.starts_at)}
          </p>
        )}
        {step === 0 && <StepPlate draft={draft} set={set} types={catalog.data.vehicle_types} />}
        {step === 1 && (
          <StepServices
            catalog={catalog.data}
            vehicleTypeId={typeId}
            card={draft.card}
            selected={services}
            others={draft.others}
            onOthers={(others) => set((d) => ({ ...d, others }))}
            products={draft.products}
            onToggle={(id) => set((d) => ({ ...d, services: toggleService(services, id, catalog.data.services) }))}
            onProduct={(id, qty) => set((d) => ({ ...d, products: { ...d.products, [id]: qty } }))}
          />
        )}
        {step === 2 && <StepPhotos draft={draft} set={set} />}
        {step === 3 && (
          <div className="mx-auto max-w-3xl">
            <h2 className="text-2xl font-extrabold sm:text-3xl">Que horas o cliente vem buscar?</h2>
            <p className="mt-1 mb-3 text-muted">Sem hora combinada? Vá direto para o nome.</p>
            <PickupPicker value={draft.pickupAt} onChange={(pickupAt) => set((d) => ({ ...d, pickupAt }))} />
            <h2 className="mt-7 text-2xl font-extrabold sm:text-3xl">Quem vai atender?</h2>
            {/* Um funcionário por linha, o nome inteiro à mostra. */}
            {!!employees.data?.length && (
              <List className="mt-3">
                {employees.data.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => submit(e.id)}
                    disabled={actions.create.isPending}
                    className="flex min-h-16 w-full items-center gap-4 px-4 py-3 text-left transition hover:bg-slate-50 active:bg-slate-100 disabled:opacity-50 sm:px-5"
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-50 text-lg font-extrabold text-brand-700">
                      {e.name.trim().charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 text-xl font-bold">{e.name}</span>
                    <ChevronRight className="size-6 shrink-0 text-slate-300" />
                  </button>
                ))}
              </List>
            )}
            {!employees.data?.length && (
              <p className="mt-8 rounded-2xl bg-amber-50 p-5 text-center text-lg text-amber-800">
                Nenhum funcionário cadastrado. Peça ao dono para cadastrar em Ajustes › Funcionários.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="sticky bottom-0 z-20 border-t border-line bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:px-5 lg:px-8">
        {step === 1 && (
          // Total numa linha própria, acima dos botões, para nunca ser cortado.
          <div className="mx-auto mb-2 flex max-w-[1400px] items-baseline justify-between gap-3">
            <span className="text-lg text-slate-600">Total</span>
            <span className="tabular text-2xl font-extrabold sm:text-3xl">{money(total)}</span>
          </div>
        )}
        <div className="mx-auto flex max-w-[1400px] items-center gap-3 sm:gap-4">
          {step > 0 && (
            <Button variant="secondary" size="lg" onClick={() => setStep(step - 1)} icon={<ArrowLeft className="size-5" />} className="shrink-0 px-4 sm:px-6" aria-label="Voltar">
              <span className="hidden sm:inline">Voltar</span>
            </Button>
          )}
          <div className="flex-1" />
          {step < 3 && (
            <Button size="lg" onClick={() => setStep(step + 1)} disabled={!canNext} icon={<ArrowRight className="size-5" />} className="w-48 shrink-0 flex-row-reverse whitespace-nowrap px-4">
              {step === 2 ? (draft.photos.length || draft.damages.length ? 'Continuar' : 'Pular fotos') : 'Continuar'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
