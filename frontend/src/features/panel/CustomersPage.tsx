import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarDays, Mail, Phone, Plus, Search, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, unwrap, type CustomerDetail } from '@/api/client'
import { CustomerBenefits } from '@/features/recurring/CustomerBenefits'
import { PrivacyCard } from '@/features/privacy/PrivacyCard'
import { isOwner, useMe } from '@/features/auth/useMe'
import { maskCpf, maskPhone } from '@/features/tablet/entry/draft'
import { StatusBadge } from '@/features/orders/OrderDetail'
import { cpfBR, dateBR, dateTime, money, phoneBR, timeAgo } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Badge, Card, EmptyState, Field, PageLoader, PlateBadge, SectionTitle } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'
import { CustomerLinkCard } from './CustomerLinkCard'
import { AddVehicleSheet, NewCustomerSheet } from './CustomerForms'

export function CustomersPage() {
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const list = useQuery({
    queryKey: ['customers', q],
    queryFn: () => unwrap(api.GET('/api/customers', { params: { query: { q: q || undefined, limit: 100 } } })),
  })
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight">Clientes</h1>
        <Button onClick={() => setCreating(true)} icon={<UserPlus className="size-5" />}>
          Novo cliente
        </Button>
      </div>
      <NewCustomerSheet open={creating} onClose={() => setCreating(false)} />
      <label className="mt-5 flex h-12 items-center gap-2 rounded-xl bg-white px-4 ring-1 ring-line focus-within:ring-2 focus-within:ring-brand-500 sm:max-w-md">
        <Search className="size-5 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, telefone, CPF ou placa" className="w-full" />
      </label>
      <div className="mt-5">
        {list.isLoading ? (
          <PageLoader />
        ) : !list.data?.length ? (
          <EmptyState icon={<Users className="size-7" />} title="Nenhum cliente encontrado" text="Cadastre em Novo cliente ou na entrada do carro, pelo tablet." />
        ) : (
          <Card className="divide-y divide-line">
            {list.data.map((c) => (
              <Link key={c.id} to={`/painel/clientes/${c.id}`} className="flex flex-wrap items-center gap-4 px-5 py-4 hover:bg-slate-50">
                <span className="grid size-11 place-items-center rounded-full bg-brand-50 font-bold text-brand-700">{c.name.slice(0, 1)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{c.name}</p>
                  <p className="truncate text-sm text-muted">
                    {phoneBR(c.whatsapp)} · {c.vehicles.join(', ')}
                  </p>
                </div>
                <div className="text-right text-sm">
                  <p className="tabular font-bold">{money(c.stats.total_spent_cents)}</p>
                  <p className="text-muted">
                    {c.stats.washes} lavagens{c.stats.last_visit ? ` · ${timeAgo(c.stats.last_visit)}` : ''}
                  </p>
                </div>
                {c.stats.receivable_cents > 0 && <Badge tone="receivable">Deve {money(c.stats.receivable_cents)}</Badge>}
              </Link>
            ))}
          </Card>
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
