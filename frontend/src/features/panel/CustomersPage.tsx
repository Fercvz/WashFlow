import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarDays, Mail, Phone, Plus, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, unwrap, type CustomerDetail, type CustomerListItem } from '@/api/client'
import { CustomerBenefits } from '@/features/recurring/CustomerBenefits'
import { PrivacyCard } from '@/features/privacy/PrivacyCard'
import { isOwner, useMe } from '@/features/auth/useMe'
import { maskCpf, maskPhone } from '@/features/tablet/entry/draft'
import { StatusBadge } from '@/features/orders/OrderDetail'
import { cpfBR, dateBR, dateTime, money, phoneBR } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Badge, Card, EmptyState, Field, PageLoader, PlateBadge, SectionTitle } from '@/shared/ui/primitives'
import { DataTable, type Column } from '@/shared/ui/DataTable'
import type { Filters } from '@/shared/ui/tableFilters'
import { useToast } from '@/shared/ui/Toast'
import { CustomerLinkCard } from './CustomerLinkCard'
import { AddVehicleSheet, NewCustomerSheet } from './CustomerForms'

type CustomerRow = CustomerListItem

const CUSTOMER_LIMIT = 1000

const customerColumns: Column<CustomerRow>[] = [
  {
    key: 'name',
    title: 'Nome',
    value: (c) => c.name,
    filter: { kind: 'text' },
    minWidth: 150,
    render: (c) => (
      <span className="flex items-center gap-3 font-bold">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-sm text-brand-700">{c.name.slice(0, 1)}</span>
        {c.name}
      </span>
    ),
  },
  { key: 'whatsapp', title: 'WhatsApp', value: (c) => c.whatsapp, filter: { kind: 'text' }, minWidth: 124, render: (c) => <span className="whitespace-nowrap">{phoneBR(c.whatsapp)}</span> },
  { key: 'vehicles', title: 'Carros', value: (c) => c.vehicles.join(', '), filter: { kind: 'text', placeholder: 'Placa ou modelo' }, minWidth: 130, render: (c) => <span className="text-slate-700">{c.vehicles.join(', ') || '—'}</span> },
  { key: 'washes', title: 'Lavagens', value: (c) => c.stats.washes, filter: { kind: 'numberRange' }, align: 'right', minWidth: 64 },
  {
    key: 'spent',
    title: 'Total gasto',
    value: (c) => c.stats.total_spent_cents / 100,
    filter: { kind: 'numberRange' },
    align: 'right',
    minWidth: 96,
    render: (c) => <span className="tabular font-bold whitespace-nowrap">{money(c.stats.total_spent_cents)}</span>,
  },
  {
    key: 'last_visit',
    title: 'Última visita',
    value: (c) => c.stats.last_visit,
    filter: { kind: 'dateRange' },
    minWidth: 124,
    render: (c) => (c.stats.last_visit ? <span className="whitespace-nowrap">{dateBR(c.stats.last_visit)}</span> : '—'),
  },
  {
    key: 'since',
    title: 'Cliente desde',
    value: (c) => c.created_at,
    filter: { kind: 'dateRange' },
    minWidth: 124,
    render: (c) => <span className="whitespace-nowrap">{dateBR(c.created_at)}</span>,
  },
  {
    key: 'receivable',
    title: 'A receber',
    value: (c) => (c.stats.receivable_cents > 0 ? 'deve' : 'em_dia'),
    filter: {
      kind: 'select',
      options: [
        { value: 'deve', label: 'Deve' },
        { value: 'em_dia', label: 'Em dia' },
      ],
    },
    minWidth: 96,
    render: (c) => (c.stats.receivable_cents > 0 ? <Badge tone="receivable">{money(c.stats.receivable_cents)}</Badge> : <span className="text-muted">Em dia</span>),
  },
]

/** Cliente no celular: nome, WhatsApp, carros e números principais num cartão. */
function CustomerCardRow({ c }: { c: CustomerRow }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 font-bold text-brand-700">{c.name.slice(0, 1)}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate font-bold">{c.name}</p>
          {c.stats.receivable_cents > 0 && <Badge tone="receivable">deve {money(c.stats.receivable_cents)}</Badge>}
        </div>
        <p className="truncate text-sm text-slate-600">
          {phoneBR(c.whatsapp)}
          {c.vehicles.length > 0 && ` · ${c.vehicles.join(', ')}`}
        </p>
        <p className="text-sm text-muted">
          {c.stats.washes} {c.stats.washes === 1 ? 'lavagem' : 'lavagens'} · {money(c.stats.total_spent_cents)}
          {c.stats.last_visit && ` · última ${dateBR(c.stats.last_visit)}`}
        </p>
      </div>
    </div>
  )
}

export function CustomersPage() {
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const [filters, setFilters] = useState<Filters>({})
  const list = useQuery({
    queryKey: ['customers', 'table'],
    queryFn: () => unwrap(api.GET('/api/customers', { params: { query: { limit: CUSTOMER_LIMIT } } })),
  })
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight lg:text-3xl">Clientes</h1>
        <Button onClick={() => setCreating(true)} icon={<UserPlus className="size-5" />}>
          Novo cliente
        </Button>
      </div>
      <NewCustomerSheet open={creating} onClose={() => setCreating(false)} />
      <div className="mt-5">
        {list.isLoading ? (
          <PageLoader />
        ) : !list.data?.length ? (
          <EmptyState icon={<Users className="size-7" />} title="Nenhum cliente cadastrado" text="Cadastre em Novo cliente ou na entrada do carro, pelo tablet." />
        ) : (
          <DataTable
            rows={list.data}
            columns={customerColumns}
            rowKey={(c) => c.id}
            filters={filters}
            onFiltersChange={setFilters}
            onRowClick={(c) => navigate(`/painel/clientes/${c.id}`)}
            initialSort={{ key: 'name', dir: 'asc' }}
            mobileCard={(c) => <CustomerCardRow c={c} />}
            empty={<EmptyState icon={<Users className="size-7" />} title="Nenhum cliente com esses filtros" />}
            footer={list.data.length >= CUSTOMER_LIMIT ? `Mostrando os ${CUSTOMER_LIMIT} primeiros clientes.` : undefined}
          />
        )}
      </div>
    </div>
  )
}

export function CustomerPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const detail = useQuery({
    queryKey: ['customer', id],
    queryFn: () => unwrap(api.GET('/api/customers/{customer_id}', { params: { path: { customer_id: id } } })),
  })
  const [editing, setEditing] = useState(false)
  const [addingCar, setAddingCar] = useState(false)
  const { data: me } = useMe()
  if (!detail.data) return <PageLoader />
  const { customer: c, vehicles, stats, orders } = detail.data
  const owner = isOwner(me)
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-8">
      <button onClick={() => navigate('/painel/clientes')} className="mb-4 flex h-11 items-center gap-2 font-semibold text-slate-500">
        <ArrowLeft className="size-5" /> Clientes
      </button>
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card className="p-6">
            <div className="flex items-center gap-4">
              <span className="grid size-14 place-items-center rounded-full bg-brand-600 text-2xl font-bold text-white">{c.name.slice(0, 1)}</span>
              <div>
                <h1 className="text-2xl font-extrabold">{c.name}</h1>
                <p className="text-muted">Cliente desde {dateBR(c.created_at)}</p>
              </div>
            </div>
            {editing ? (
              <EditCustomer detail={detail.data} onDone={() => setEditing(false)} />
            ) : (
              <>
                <ul className="mt-5 flex flex-col gap-2.5 text-[15px]">
                  <li className="flex items-center gap-2.5"><Phone className="size-4 text-slate-400" /> {phoneBR(c.whatsapp)}</li>
                  <li className="flex items-center gap-2.5"><Mail className="size-4 text-slate-400" /> {c.email}</li>
                  <li className="flex items-center gap-2.5"><CalendarDays className="size-4 text-slate-400" /> Aniversário {dateBR(c.birth_date)}</li>
                  <li className="text-muted">CPF {cpfBR(c.cpf)} · {c.accepts_marketing ? 'aceita promoções' : 'não aceita promoções'}</li>
                </ul>
                <Button variant="secondary" className="mt-5" onClick={() => setEditing(true)}>Editar dados</Button>
              </>
            )}
          </Card>
          <CustomerBenefits customerId={c.id} vehicles={vehicles} />
          <CustomerLinkCard customerId={c.id} name={c.name} whatsapp={c.whatsapp} />
          {owner && <PrivacyCard customerId={c.id} name={c.name} erasedAt={c.erased_at} />}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <div className="grid grid-cols-3 gap-3">
            {[
              ['Gasto total', money(stats.total_spent_cents)],
              ['Lavagens', String(stats.washes)],
              ['A receber', money(stats.receivable_cents)],
            ].map(([l, v]) => (
              <Card key={l} className="min-w-0 p-3 sm:p-5">
                <p className="text-sm text-muted">{l}</p>
                <p className="tabular truncate text-lg font-extrabold sm:text-2xl" title={v}>{v}</p>
              </Card>
            ))}
          </div>
          <div>
            <div className="flex items-center justify-between gap-3">
              <SectionTitle>Veículos</SectionTitle>
              {!c.erased_at && (
                <Button variant="ghost" className="-mt-3" onClick={() => setAddingCar(true)} icon={<Plus className="size-5" />}>
                  Incluir carro
                </Button>
              )}
            </div>
            <Card className="divide-y divide-line">
              {vehicles.length === 0 && <p className="p-5 text-muted">Nenhum carro cadastrado.</p>}
              {vehicles.map((v) => (
                <div key={v.id} className="flex items-center gap-4 px-5 py-4">
                  <PlateBadge plate={v.plate_display ?? v.provisional_label} size="sm" />
                  <span className="font-semibold">{v.model}</span>
                  <span className="text-muted">{v.color}</span>
                </div>
              ))}
            </Card>
            <AddVehicleSheet customerId={c.id} open={addingCar} onClose={() => setAddingCar(false)} />
          </div>
          <div>
            <SectionTitle>Histórico</SectionTitle>
            <Card className="divide-y divide-line">
              {orders.length === 0 && <p className="p-5 text-muted">Nenhuma lavagem ainda.</p>}
              {orders.map((o) => (
                <Link key={o.id} to={`/painel/os/${o.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">OS {o.number} · {o.vehicle_model}</p>
                    <p className="text-sm text-muted">{dateTime(o.created_at)}</p>
                  </div>
                  <StatusBadge order={{ status: o.status as 'delivered', payment_status: o.payment_status as 'paid' }} />
                  <span className="tabular w-24 text-right font-bold">{money(o.total_cents)}</span>
                </Link>
              ))}
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}

function EditCustomer({ detail, onDone }: { detail: CustomerDetail; onDone: () => void }) {
  const c = detail.customer
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    name: c.name,
    whatsapp: maskPhone(c.whatsapp.replace(/^55/, '')),
    email: c.email,
    cpf: maskCpf(c.cpf),
    birth_date: c.birth_date,
    accepts_marketing: c.accepts_marketing,
  })
  const save = useMutation({
    mutationFn: () => unwrap(api.PUT('/api/customers/{customer_id}', { params: { path: { customer_id: c.id } }, body: form })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer', c.id] })
      qc.invalidateQueries({ queryKey: ['customers'] })
      toast.success('Cadastro atualizado.')
      onDone()
    },
    onError: (e) => toast.error(e.message),
  })
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }))
  return (
    <div className="mt-5 flex flex-col gap-3">
      <Field label="Nome" value={form.name} onChange={(e) => set({ name: e.target.value })} />
      <Field label="WhatsApp" value={form.whatsapp} onChange={(e) => set({ whatsapp: maskPhone(e.target.value) })} />
      <Field label="E-mail" value={form.email} onChange={(e) => set({ email: e.target.value })} />
      <Field label="CPF" value={form.cpf} onChange={(e) => set({ cpf: maskCpf(e.target.value) })} />
      <Field label="Aniversário" type="date" value={form.birth_date} onChange={(e) => set({ birth_date: e.target.value })} />
      <label className="flex items-center gap-3">
        <input type="checkbox" className="size-5 accent-brand-600" checked={form.accepts_marketing} onChange={(e) => set({ accepts_marketing: e.target.checked })} />
        Aceita receber promoções
      </label>
      <div className="flex gap-2">
        <Button onClick={() => save.mutate()} loading={save.isPending}>Salvar</Button>
        <Button variant="secondary" onClick={onDone}>Cancelar</Button>
      </div>
    </div>
  )
}
