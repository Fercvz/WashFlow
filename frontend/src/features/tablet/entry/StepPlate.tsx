import clsx from 'clsx'
import { CarFront, History, Lightbulb, TriangleAlert, User, UserPlus, UserX, X } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import type { VehicleCard, VehicleType } from '@/api/client'
import { useLookup } from '@/features/orders/api'
import { PickupPicker } from '@/features/orders/PickupPicker'
import { timeAgo } from '@/lib/format'
import { cleanPlate, isValidPlate, plateKey } from '@/lib/plate'
import { Field, PlateBadge } from '@/shared/ui/primitives'
import { GenderPicker } from '@/shared/ui/ChoicePills'
import { SearchSelect } from '@/shared/ui/SearchSelect'
import { cpfIssue, emailIssue, maskCpf, maskPhone, withCard, type Draft } from './draft'
import { searchOptions, VEHICLE_COLORS, VEHICLE_MODELS } from './vehicleCatalog'
import { SwitchRow } from '@/shared/ui/Switch'

function KnownCar({ card, selected, onSelect }: { card: VehicleCard; selected: boolean; onSelect: () => void }) {
  const open = card.open_order_number != null
  return (
    <button
      onClick={onSelect}
      disabled={open}
      className={clsx(
        'flex w-full min-w-0 flex-col gap-2 rounded-2xl bg-white p-3 text-left sm:gap-3 sm:p-4 ring-2 ring-inset transition animate-pop',
        // O contorno azul já mostra que o carro foi escolhido.
        selected ? 'bg-brand-50/40 ring-brand-500 shadow-card' : 'ring-transparent shadow-sm',
        open && 'opacity-70',
      )}
    >
      <div className="flex items-center gap-3">
        <PlateBadge plate={card.vehicle.plate_display ?? card.vehicle.provisional_label} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold">
            {card.vehicle.model} <span className="font-medium text-muted">· {card.vehicle.color}</span>
          </p>
          <p className="flex min-w-0 items-center gap-1.5 text-slate-600">
            <User className="size-4 shrink-0" /> <span className="truncate">{card.customer_name}</span>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-sm font-semibold">
        {open ? (
          <span className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-amber-800">
            <TriangleAlert className="size-4" /> Já está no pátio (OS {card.open_order_number})
          </span>
        ) : (
          <span className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-slate-600">
            <History className="size-4" /> {card.washes} {card.washes === 1 ? 'lavagem' : 'lavagens'}
            {card.last_visit ? ` · última ${timeAgo(card.last_visit)}` : ''}
          </span>
        )}
        {card.suggestions.map((s) => (
          <span key={s.service_id} className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-amber-800">
            <Lightbulb className="size-4" /> {s.service_name}: última há {s.days_since} dias
          </span>
        ))}
      </div>
    </button>
  )
}

/** Hora combinada para a retirada: logo depois do carro, antes dos dados do cliente, para ninguém pular sem ver. */
function PickupField({ draft, set }: { draft: Draft; set: (fn: (d: Draft) => Draft) => void }) {
  return (
    <div>
      <p className="text-xl font-extrabold">Que horas o cliente vem buscar?</p>
      <p className="mb-3 text-muted">Sem hora combinada? Pode pular.</p>
      <PickupPicker value={draft.pickupAt} onChange={(pickupAt) => set((d) => ({ ...d, pickupAt }))} />
    </div>
  )
}

/** Dados do cliente, com a opção de não informar (lavagem única). */
function CustomerFields({ draft, set }: { draft: Draft; set: (fn: (d: Draft) => Draft) => void }) {
  const setCustomer = (p: Partial<Draft['customer']>) => set((d) => ({ ...d, customer: { ...d.customer, ...p } }))
  return (
    <>
      <p className="mb-4 text-[15px] font-bold tracking-wide text-slate-500 uppercase">Cliente</p>
      <button
        type="button"
        onClick={() => set((d) => ({ ...d, walkIn: !d.walkIn }))}
        className={clsx(
          'flex min-h-14 w-full items-center justify-center gap-2 rounded-xl px-3 text-base font-semibold transition active:scale-[0.98]',
          draft.walkIn ? 'bg-brand-50 text-brand-700 ring-2 ring-brand-300' : 'bg-white text-slate-800 shadow-sm ring-1 ring-slate-300',
        )}
      >
        {draft.walkIn ? <UserPlus className="size-5 shrink-0" /> : <UserX className="size-5 shrink-0" />}
        {draft.walkIn ? 'Informar os dados do cliente' : 'Não informar (lavagem única)'}
      </button>
      {draft.walkIn ? (
        <p className="mt-3 text-slate-600">
          Entra como <strong>Cliente avulso</strong>, sem aviso no WhatsApp nem fidelidade.
        </p>
      ) : (
        <div className="mt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome completo" className="sm:col-span-2" value={draft.customer.name} onChange={(e) => setCustomer({ name: e.target.value })} />
            <Field
              label="WhatsApp"
              inputMode="tel"
              placeholder="(43) 99999-0000"
              value={draft.customer.whatsapp}
              onChange={(e) => setCustomer({ whatsapp: maskPhone(e.target.value) })}
            />
            <Field label="E-mail (opcional)" error={emailIssue(draft.customer.email)} type="email" inputMode="email" value={draft.customer.email} onChange={(e) => setCustomer({ email: e.target.value })} />
            <Field label="CPF (opcional)" error={cpfIssue(draft.customer.cpf)} inputMode="numeric" placeholder="000.000.000-00" value={draft.customer.cpf} onChange={(e) => setCustomer({ cpf: maskCpf(e.target.value) })} />
            <Field label="Data de aniversário (opcional)" type="date" value={draft.customer.birth_date} onChange={(e) => setCustomer({ birth_date: e.target.value })} />
            <div className="sm:col-span-2">
              <GenderPicker value={draft.customer.gender ?? ''} onChange={(gender) => setCustomer({ gender })} />
            </div>
          </div>
          <div className="mt-4">
            <SwitchRow
              label="Aceita receber promoções"
              hint="Pelo WhatsApp"
              checked={draft.customer.accepts_marketing}
              onChange={(accepts_marketing) => setCustomer({ accepts_marketing })}
            />
          </div>
          <Field
            label="Código de indicação (se alguém indicou)"
            className="mt-4"
            placeholder="Ex.: ANA7K2"
            autoCapitalize="characters"
            value={draft.referral}
            onChange={(e) => set((d) => ({ ...d, referral: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))}
          />
          <p className="mt-3 text-sm text-muted">Se o CPF já estiver cadastrado, o carro entra no cadastro desse cliente.</p>
        </div>
      )}
    </>
  )
}

export function StepPlate({
  draft,
  set,
  types,
}: {
  draft: Draft
  set: (fn: (d: Draft) => Draft) => void
  types: VehicleType[]
}) {
  const plate = cleanPlate(draft.plate)
  const lookup = useLookup(draft.noPlate ? '' : plate)
  const matches = useMemo(() => lookup.data ?? [], [lookup.data])
  const exact = isValidPlate(plate)
    ? matches.find((m) => m.vehicle.plate_display && plateKey(m.vehicle.plate_display) === plateKey(plate))
    : undefined
  const isNew = draft.noPlate || (isValidPlate(plate) && !lookup.isFetching && !exact && lookup.isFetched)

  // Placa completa e já conhecida: seleciona o carro sozinho.
  useEffect(() => {
    if (exact && draft.card?.vehicle.id !== exact.vehicle.id) set((d) => withCard(d, exact))
    // Mudou a placa e o carro escolhido não aparece mais na busca: desmarca.
    if (draft.card && lookup.isFetched && !lookup.isFetching && !matches.some((m) => m.vehicle.id === draft.card?.vehicle.id)) {
      set((d) => withCard(d, null))
    }
  }, [exact, draft.card, matches, lookup.isFetched, lookup.isFetching, set])

  const setVehicle = (p: Partial<Draft['vehicle']>) => set((d) => ({ ...d, vehicle: { ...d.vehicle, ...p } }))

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-8">
      <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
        {/* Campo no formato da placa Mercosul: dá para ver na hora o que foi digitado. */}
        <label className="relative block overflow-hidden rounded-2xl bg-white shadow-card ring-2 ring-slate-800 focus-within:ring-[3px] focus-within:ring-brand-500">
          <span className="flex h-5 items-center justify-center bg-[#1E40AF] text-[10px] font-bold tracking-[0.35em] sm:h-7 sm:text-xs text-white">BRASIL</span>
          {draft.noPlate ? (
            <span className="flex h-16 items-center justify-center font-mono text-2xl font-bold tracking-[0.12em] sm:h-24 sm:text-4xl">SEM PLACA</span>
          ) : (
            <input
              autoFocus
              value={plate}
              onChange={(e) => set((d) => ({ ...d, plate: cleanPlate(e.target.value) }))}
              placeholder="ABC1D23"
              aria-label="Placa"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              maxLength={8}
              className="tabular block h-16 w-full min-w-0 bg-transparent px-12 text-center font-mono text-3xl font-bold tracking-[0.12em] uppercase placeholder:text-slate-300 sm:h-24 sm:text-5xl sm:tracking-[0.18em]"
            />
          )}
          {(plate || draft.noPlate) && (
            <button
              type="button"
              onClick={() => set((d) => ({ ...withCard(d, null), plate: '', noPlate: false }))}
              className="absolute right-3 bottom-3 grid size-10 place-items-center rounded-full bg-slate-100 text-slate-500 sm:bottom-6 sm:size-12"
              aria-label="Limpar placa"
            >
              <X className="size-6" />
            </button>
          )}
        </label>
        <button
          onClick={() => set((d) => ({ ...withCard(d, null), noPlate: !d.noPlate, plate: '' }))}
          className={clsx(
            'flex h-14 items-center justify-center gap-2 rounded-xl text-base font-semibold transition active:scale-[0.98]',
            // No celular, com a placa já digitada, o botão sai para os carros encontrados caberem acima do teclado.
            plate && 'max-sm:hidden',
            draft.noPlate ? 'bg-brand-50 text-brand-700 ring-2 ring-brand-300' : 'bg-white text-slate-800 shadow-sm ring-1 ring-slate-300',
          )}
        >
          <CarFront className="size-5" /> {draft.noPlate ? 'Voltar a digitar a placa' : 'Carro sem placa (zero km)'}
        </button>
      </div>

      <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
        {!draft.noPlate &&
          plate.length >= 3 &&
          matches.map((m) => (
            <KnownCar key={m.vehicle.id} card={m} selected={draft.card?.vehicle.id === m.vehicle.id} onSelect={() => set((d) => withCard(d, m))} />
          ))}
        {!draft.noPlate && plate.length >= 3 && !isNew && matches.length === 0 && !lookup.isFetching && (
          <p className="rounded-2xl bg-white p-5 text-lg text-muted shadow-sm">Nenhum carro com essa placa ainda. Termine de digitar.</p>
        )}

        {draft.card && !draft.card.open_order_number && (
          <div className="rounded-3xl bg-white p-4 shadow-card animate-pop sm:p-6">
            <PickupField draft={draft} set={set} />
          </div>
        )}
        {isNew && !draft.card && (
          <div className="flex flex-col gap-5 rounded-3xl bg-white p-4 shadow-card animate-pop sm:p-6">
            <p className="text-[15px] font-bold tracking-wide text-slate-500 uppercase">Carro novo</p>
            {/* Lista na mesma linha do rótulo: ocupa pouco espaço, qualquer número de tipos. */}
            <label className="flex items-center gap-3">
              <span className="w-24 shrink-0 text-sm leading-tight font-semibold text-slate-700">Tipo do veículo</span>
              <select
                value={draft.vehicle.vehicle_type_id}
                onChange={(e) => setVehicle({ vehicle_type_id: e.target.value })}
                className={clsx(
                  'h-14 w-full min-w-0 rounded-xl bg-white px-3 text-base font-semibold ring-1 ring-line focus:ring-2 focus:ring-brand-500',
                  !draft.vehicle.vehicle_type_id && 'text-slate-400',
                )}
              >
                <option value="" disabled>
                  Escolha
                </option>
                {types
                  .filter((t) => t.active)
                  .map((t) => (
                    <option key={t.id} value={t.id} className="text-ink">
                      {t.name}
                    </option>
                  ))}
              </select>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <SearchSelect
                label="Marca e modelo"
                placeholder="Busque: Kwid, Onix, HB20…"
                value={draft.vehicle.model}
                options={VEHICLE_MODELS}
                search={searchOptions}
                openOnFocus={false}
                onChange={(model) => setVehicle({ model })}
              />
              <SearchSelect
                label="Cor"
                placeholder="Busque a cor"
                value={draft.vehicle.color}
                options={VEHICLE_COLORS}
                search={searchOptions}
                onChange={(color) => setVehicle({ color })}
              />
            </div>
            <div className="border-t border-line pt-5">
              <PickupField draft={draft} set={set} />
            </div>
            <div className="border-t border-line pt-5">
              <CustomerFields draft={draft} set={set} />
            </div>
          </div>
        )}
        {/* Carro que só veio como avulso: segue sem perguntar nada, ou cadastra o cliente agora. */}
        {draft.card?.walk_in && !draft.card.open_order_number && (
          <div className="rounded-3xl bg-white p-4 shadow-card animate-pop sm:p-6">
            <CustomerFields draft={draft} set={set} />
          </div>
        )}
      </div>
    </div>
  )
}
