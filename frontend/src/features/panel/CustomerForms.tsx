import { useMutation, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, unwrap } from '@/api/client'
import { useCatalog } from '@/features/orders/api'
import { cpfValid, maskCpf, maskPhone } from '@/features/tablet/entry/draft'
import { searchOptions, VEHICLE_COLORS, VEHICLE_MODELS } from '@/features/tablet/entry/vehicleCatalog'
import { cleanPlate, isValidPlate } from '@/lib/plate'
import { Button } from '@/shared/ui/Button'
import { GenderPicker, type Gender } from '@/shared/ui/ChoicePills'
import { Field } from '@/shared/ui/primitives'
import { SearchSelect } from '@/shared/ui/SearchSelect'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'

type Car = { plate: string; model: string; color: string; vehicle_type_id: string }
const emptyCar: Car = { plate: '', model: '', color: '', vehicle_type_id: '' }
const carStarted = (c: Car) => !!(c.plate || c.model || c.color || c.vehicle_type_id)
const carMissing = (c: Car) =>
  [!isValidPlate(cleanPlate(c.plate)) && 'placa', !c.vehicle_type_id && 'tipo', !c.model.trim() && 'modelo', !c.color.trim() && 'cor'].filter(
    Boolean,
  ) as string[]

/** Placa, tipo, marca/modelo e cor: os mesmos campos da entrada do tablet. */
function CarFields({ car, set }: { car: Car; set: (p: Partial<Car>) => void }) {
  const catalog = useCatalog()
  return (
    <div className="flex flex-col gap-4">
      <Field label="Placa" placeholder="ABC1D23" value={car.plate} onChange={(e) => set({ plate: cleanPlate(e.target.value) })} className="max-w-48" />
      <div>
        <p className="mb-2 text-sm font-semibold text-slate-700">Tipo do veículo</p>
        <div className="flex flex-wrap gap-2">
          {(catalog.data?.vehicle_types ?? [])
            .filter((t) => t.active)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => set({ vehicle_type_id: t.id })}
                className={clsx(
                  'h-11 rounded-xl px-3 text-sm font-semibold',
                  car.vehicle_type_id === t.id ? 'bg-brand-600 text-white' : 'bg-white text-slate-700 ring-1 ring-line',
                )}
              >
                {t.name}
              </button>
            ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SearchSelect label="Marca e modelo" placeholder="Busque: Kwid, Onix…" value={car.model} options={VEHICLE_MODELS} search={searchOptions} onChange={(model) => set({ model })} />
        <SearchSelect label="Cor" placeholder="Busque a cor" value={car.color} options={VEHICLE_COLORS} search={searchOptions} onChange={(color) => set({ color })} />
      </div>
    </div>
  )
}

const carBody = (c: Car) => ({ plate: cleanPlate(c.plate), no_plate: false, model: c.model.trim(), color: c.color.trim(), vehicle_type_id: c.vehicle_type_id })

/** Cadastro de cliente pelo painel, com o carro (opcional). */
export function NewCustomerSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({ name: '', whatsapp: '', email: '', cpf: '', birth_date: '', accepts_marketing: true, gender: '' as Gender })
  const [car, setCar] = useState<Car>(emptyCar)
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }))
  const missing = [
    form.name.trim().length < 2 && 'nome',
    ![10, 11].includes(form.whatsapp.replace(/\D/g, '').length) && 'WhatsApp',
    !/^\S+@\S+\.\S+$/.test(form.email.trim()) && 'e-mail',
    !cpfValid(form.cpf) && 'CPF',
    !form.birth_date && 'aniversário',
    ...(carStarted(car) ? carMissing(car).map((m) => `${m} do carro`) : []),
  ].filter(Boolean) as string[]

  const save = useMutation({
    mutationFn: async () => {
      const c = await unwrap(api.POST('/api/customers', { body: { ...form, gender: form.gender || null } }))
      if (carStarted(car)) {
        try {
          await unwrap(api.POST('/api/customers/{customer_id}/vehicles', { params: { path: { customer_id: c.id } }, body: carBody(car) }))
        } catch (e) {
          toast.error(`Cliente cadastrado, mas o carro não: ${(e as Error).message}`)
        }
      }
      return c
    },
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ['customers'] })
      toast.success('Cliente cadastrado.')
      onClose()
      navigate(`/painel/clientes/${c.id}`)
    },
    onError: (e) => toast.error(e.message),
  })

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Novo cliente"
      wide
      footer={
        <div className="flex w-full flex-col gap-2">
          {missing.length > 0 && <p className="text-center text-sm text-muted">Falta: {missing.join(', ')}</p>}
          <Button size="lg" block onClick={() => save.mutate()} loading={save.isPending} disabled={missing.length > 0}>
            Cadastrar cliente
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome completo" className="sm:col-span-2" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          <Field label="WhatsApp" inputMode="tel" placeholder="(43) 99999-0000" value={form.whatsapp} onChange={(e) => set({ whatsapp: maskPhone(e.target.value) })} />
          <Field label="E-mail" type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
          <Field label="CPF" inputMode="numeric" placeholder="000.000.000-00" value={form.cpf} onChange={(e) => set({ cpf: maskCpf(e.target.value) })} />
          <Field label="Data de aniversário" type="date" value={form.birth_date} onChange={(e) => set({ birth_date: e.target.value })} />
          <div className="sm:col-span-2">
            <GenderPicker value={form.gender} onChange={(gender) => set({ gender })} />
          </div>
        </div>
        <label className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3">
          <input type="checkbox" className="size-5 accent-brand-600" checked={form.accepts_marketing} onChange={(e) => set({ accepts_marketing: e.target.checked })} />
          Cliente aceita receber promoções pelo WhatsApp
        </label>
        <div className="border-t border-line pt-5">
          <p className="text-lg font-bold">Carro (opcional)</p>
          <p className="mb-4 text-sm text-muted">Dá para incluir depois, na ficha do cliente.</p>
          <CarFields car={car} set={(p) => setCar((c) => ({ ...c, ...p }))} />
        </div>
      </div>
    </Sheet>
  )
}

/** Mais um carro na ficha do cliente. */
export function AddVehicleSheet({ customerId, open, onClose }: { customerId: string; open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [car, setCar] = useState<Car>(emptyCar)
  const missing = carMissing(car)
  const save = useMutation({
    mutationFn: () => unwrap(api.POST('/api/customers/{customer_id}/vehicles', { params: { path: { customer_id: customerId } }, body: carBody(car) })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer', customerId] })
      toast.success('Carro incluído.')
      setCar(emptyCar)
      onClose()
    },
    onError: (e) => toast.error(e.message),
  })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Incluir carro"
      footer={
        <Button size="lg" block onClick={() => save.mutate()} loading={save.isPending} disabled={missing.length > 0}>
          Incluir carro
        </Button>
      }
    >
      <CarFields car={car} set={(p) => setCar((c) => ({ ...c, ...p }))} />
    </Sheet>
  )
}
