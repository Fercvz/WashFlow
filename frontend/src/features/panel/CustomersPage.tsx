import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Banknote, CalendarDays, Car, ChevronRight, Coins, IdCard, Link2, Mail, MessageCircle, Pencil, Phone, Plus, UserPlus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, unwrap, type CustomerDetail, type CustomerListItem } from '@/api/client'
import { CustomerBenefits } from '@/features/recurring/CustomerBenefits'
import { useClubCustomers } from '@/features/recurring/api'
import { applyClub, debtOf, matchesCustomer, EMPTY_FILTER, type ClubFilter } from '@/features/recurring/club'
import { ClubIcons } from '@/features/recurring/ClubIcons'
import { useClubNames } from '@/features/recurring/ClubPeoplePage'
import { FilterBar, FilterSheet } from '@/features/recurring/FilterSheet'
import { CLUB_MESSAGE_KEYS, SendMessagesSheet } from '@/features/recurring/SendMessagesSheet'
import { SpendingSheet } from '@/features/recurring/SpendingSheet'
import { PrivacyCard } from '@/features/privacy/PrivacyCard'
import { isOwner, useMe } from '@/features/auth/useMe'
import { cpfIssue, emailIssue, maskCpf, maskPhone } from '@/features/tablet/entry/draft'
import { StatusBadge } from '@/features/orders/OrderDetail'
import { cpfBR, dateBR, dateTime, money, phoneBR } from '@/lib/format'
import { SearchField } from '@/shared/ui/Filters'
import { PageTitle, Stat } from '@/shared/ui/Layout'
import { Button } from '@/shared/ui/Button'
import { GenderPicker, genderLabel, genderOf } from '@/shared/ui/ChoicePills'
import { BottomBar } from '@/shared/ui/BottomBar'
import { Collapsible } from '@/shared/ui/Collapsible'
import { Badge, Card, EmptyState, Field, PageLoader, PlateBadge } from '@/shared/ui/primitives'
import { DataTable, type Column } from '@/shared/ui/DataTable'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { CustomerLinkCard } from './CustomerLinkCard'
import { AddVehicleSheet, NewCustomerSheet } from './CustomerForms'
import { SwitchRow } from '@/shared/ui/Switch'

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
      <span className="flex items-center gap-2">
        <span className="font-bold">{c.name}</span>
        <ClubIcons row={c} />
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
    value: (c) => (debtOf(c) > 0 ? 'deve' : 'em_dia'),
    filter: {
      kind: 'select',
      options: [
        { value: 'deve', label: 'Deve' },
        { value: 'em_dia', label: 'Em dia' },
      ],
    },
    minWidth: 96,
    render: (c) => (debtOf(c) > 0 ? <Badge tone="receivable">{money(debtOf(c))}</Badge> : <span className="text-muted">Em dia</span>),
  },
]

/** Cliente no celular: cartão baixo, com nome, números, ícones do clube e última visita. */
function CustomerCardRow({ c, showDebt }: { c: CustomerRow; showDebt: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 font-bold break-words">{c.name}</p>
        {showDebt && debtOf(c) > 0 && <Badge tone="receivable" className="shrink-0">deve {money(debtOf(c))}</Badge>}
      </div>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-muted">
          {c.stats.washes} {c.stats.washes === 1 ? 'lavagem' : 'lavagens'} · <span className="font-semibold text-ink">{money(c.stats.total_spent_cents)}</span>
        </p>
        <ClubIcons row={c} />
      </div>
      {c.stats.last_visit && (
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <CalendarDays className="size-4 shrink-0 text-slate-400" /> Última visita: {dateBR(c.stats.last_visit)}
        </p>
      )}
    </div>
  )
}

export function CustomersPage() {
  const navigate = useNavigate()
  const { data: me } = useMe()
  const [creating, setCreating] = useState(false)
  const [filter, setFilter] = useState<ClubFilter>(EMPTY_FILTER)
  const [filtering, setFiltering] = useState(false)
  const [sending, setSending] = useState(false)
  const [search, setSearch] = useState('')
  const list = useClubCustomers()
  const names = useClubNames()
  const all = useMemo(() => list.data ?? [], [list.data])
  const rows = useMemo(() => {
    return applyClub(all.filter((c) => matchesCustomer(c, search)), filter, SCOPE_ALL)
  }, [all, filter, search])
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-8 lg:py-8">
      <BottomBar>
        <Button size="lg" onClick={() => setCreating(true)} icon={<UserPlus className="size-6" />}>
          Novo cliente
        </Button>
      </BottomBar>
      <NewCustomerSheet open={creating} onClose={() => setCreating(false)} />
      <div>
        {list.isLoading ? (
          <PageLoader />
        ) : !list.data?.length ? (
          <EmptyState icon={<Users className="size-7" />} title="Nenhum cliente cadastrado" />
        ) : (
          <div className="flex flex-col gap-3">
            <FilterBar value={filter} onChange={setFilter} onOpen={() => setFiltering(true)} shown={rows.length} total={all.length} names={names}>
              <SearchField value={search} onChange={setSearch} placeholder="Nome, telefone ou placa" label="Buscar cliente" />
            </FilterBar>
            <div className="flex min-h-12 items-center justify-between gap-2">
              <p className="text-muted">{rows.length === 1 ? '1 cliente' : `${rows.length} clientes`}</p>
              {isOwner(me) && rows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSending(true)}
                  className="flex h-12 items-center gap-2 rounded-xl bg-white px-4 font-semibold text-brand-700 ring-1 ring-brand-200 transition active:scale-[0.98]"
                >
                  <MessageCircle className="size-5" /> Mensagens
                  <span className="grid h-6 min-w-6 place-items-center rounded-full bg-brand-600 px-1.5 text-sm font-bold text-white">{rows.length}</span>
                </button>
              )}
            </div>
            <DataTable
              hideFilters
              rows={rows}
              columns={isOwner(me) ? customerColumns : customerColumns.filter((col) => col.key !== 'receivable')}
              rowKey={(c) => c.id}
              filters={{}}
              onFiltersChange={() => undefined}
              onRowClick={(c) => navigate(`/painel/clientes/${c.id}`)}
              mobileCard={(c) => <CustomerCardRow c={c} showDebt={isOwner(me)} />}
              empty={<EmptyState icon={<Users className="size-7" />} title="Nenhum cliente com esses filtros" />}
              footer={list.data.length >= CUSTOMER_LIMIT ? `Mostrando os ${CUSTOMER_LIMIT} primeiros clientes.` : undefined}
            />
          </div>
        )}
      </div>
      <FilterSheet open={filtering} onClose={() => setFiltering(false)} value={filter} onApply={setFilter} rows={all} scope={SCOPE_ALL} names={names} manager={isOwner(me)} />
      <SendMessagesSheet open={sending} onClose={() => setSending(false)} customerIds={rows.map((r) => r.id)} keys={CLUB_MESSAGE_KEYS.all} />
    </div>
  )
}

const SCOPE_ALL = { kind: 'all' } as const

export function CustomerPage() {
  const { id = '' } = useParams()
  const detail = useQuery({
    queryKey: ['customer', id],
    queryFn: () => unwrap(api.GET('/api/customers/{customer_id}', { params: { path: { customer_id: id } } })),
  })
  const [editing, setEditing] = useState(false)
  const [addingCar, setAddingCar] = useState(false)
  const [allOrders, setAllOrders] = useState(false)
  const [spending, setSpending] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const { data: me } = useMe()
  if (!detail.data) return <PageLoader />
  const { customer: c, vehicles, stats, orders } = detail.data
  const owner = isOwner(me)
  const bucket = !!c.is_deleted_bucket
  const owed = stats.receivable_cents + (owner ? (stats.overdue_cents ?? 0) : 0)
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 lg:px-8 lg:py-8">
      <PageTitle
        back="/painel/clientes"
        title={c.name}
        subtitle={bucket ? 'Histórico anônimo dos clientes excluídos' : `Cliente desde ${dateBR(c.created_at)}`}
        action={
          !editing &&
          !bucket && (
            <button
              onClick={() => setEditing(true)}
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-slate-600 shadow-sm ring-1 ring-line"
              aria-label="Editar dados"
              title="Editar dados"
            >
              <Pencil className="size-5" />
            </button>
          )
        }
      />
      {/* Uma coluna só, na ordem do dia a dia: dados e números, carros, histórico, link e LGPD. */}
      <div className="flex flex-col gap-5">
        <Card className="p-4 sm:p-6">
          {bucket ? (
            <p className="mt-3 text-[15px] text-slate-600">
              Quem é excluído some da lista. As lavagens e os valores ficam aqui, sem nome, para o faturamento e os números não mudarem.
            </p>
          ) : editing ? (
            <EditCustomer detail={detail.data} onDone={() => setEditing(false)} />
          ) : (
            <>
              <ul className="flex flex-col gap-1.5 text-[15px]">
                <li className="flex items-center gap-2.5"><Phone className="size-4 shrink-0 text-slate-400" /> {phoneBR(c.whatsapp)}</li>
                <li className="flex min-w-0 items-center gap-2.5"><Mail className="size-4 shrink-0 text-slate-400" /> <span className="truncate">{c.email || 'E-mail não informado'}</span></li>
                <li className="flex items-center gap-2.5"><CalendarDays className="size-4 shrink-0 text-slate-400" /> Aniversário {c.birth_date ? dateBR(c.birth_date) : 'não informado'}{genderLabel(c.gender) ? ` · ${genderLabel(c.gender)}` : ''}</li>
                <li className="flex items-center gap-2.5 text-muted"><IdCard className="size-4 shrink-0 text-slate-400" /> CPF {c.cpf ? cpfBR(c.cpf) : 'não informado'} · {c.accepts_marketing ? 'aceita promoções' : 'não aceita promoções'}</li>
              </ul>
            </>
          )}
        </Card>
        {/* Três números lado a lado; lavagens no meio, em destaque. */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <Stat centered icon={Coins} tone="done" label="Gasto total" value={money(stats.total_spent_cents)} onClick={() => setSpending(true)} />
          <Stat centered icon={Car} label="Lavagens" value={String(stats.washes)} />
          <Stat centered icon={Banknote} tone="neutral" label={owed > 0 ? 'Devendo' : 'A receber'} value={money(owed)} warn={owed > 0} />
        </div>
        <SpendingSheet open={spending} onClose={() => setSpending(false)} customerId={c.id} />
        {!bucket && <Collapsible
          id="cliente.veiculos"
          title={`Veículos (${vehicles.length})`}
          action={
            !c.erased_at && (
              <Button variant="ghost" onClick={() => setAddingCar(true)} icon={<Plus className="size-5" />}>
                Incluir carro
              </Button>
            )
          }
        >
          <Card className="divide-y divide-line">
            {vehicles.length === 0 && <p className="p-5 text-muted">Nenhum carro cadastrado.</p>}
            {vehicles.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5 sm:py-4">
                <PlateBadge plate={v.plate_display ?? v.provisional_label} size="sm" />
                <span className="font-semibold">{v.model}</span>
                <span className="text-muted">{v.color}</span>
              </div>
            ))}
          </Card>
        </Collapsible>}
        <AddVehicleSheet customerId={c.id} open={addingCar} onClose={() => setAddingCar(false)} />
        <Collapsible id="cliente.historico" title={`Histórico (${orders.length})`}>
          <Card className="divide-y divide-line">
            {orders.length === 0 && <p className="p-5 text-muted">Nenhuma lavagem ainda.</p>}
            {(allOrders ? orders : orders.slice(0, 3)).map((o) => (
              <Link key={o.id} to={`/painel/os/${o.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">OS {o.number} · {o.vehicle_model}</p>
                  <p className="text-sm text-muted">{dateTime(o.created_at)}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="tabular font-bold">{money(o.total_cents)}</span>
                  <StatusBadge order={{ status: o.status as 'delivered', payment_status: o.payment_status as 'paid' }} />
                </div>
              </Link>
            ))}
            {orders.length > 3 && (
              <button type="button" onClick={() => setAllOrders(!allOrders)} className="flex h-12 w-full items-center justify-center font-semibold text-brand-700 hover:bg-slate-50">
                {allOrders ? 'Mostrar só as últimas 3' : `Ver todas (${orders.length})`}
              </button>
            )}
          </Card>
        </Collapsible>
        {!bucket && (
          <>
            <Collapsible id="cliente.beneficios" title="Clube">
              <CustomerBenefits customerId={c.id} vehicles={vehicles} canMessage={!c.erased_at} />
            </Collapsible>
            <Collapsible id="cliente.link" title="Link pessoal">
              <Card>
                <button type="button" onClick={() => setLinkOpen(true)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left hover:bg-slate-50">
                  <Link2 className="size-5 shrink-0 text-slate-500" />
                  <span className="min-w-0 flex-1 text-slate-600">Histórico, fotos da inspeção e dados</span>
                  <ChevronRight className="size-5 shrink-0 text-slate-400" />
                </button>
              </Card>
              <Sheet open={linkOpen} onClose={() => setLinkOpen(false)} title="Link pessoal">
                <CustomerLinkCard customerId={c.id} name={c.name} whatsapp={c.whatsapp} bare />
              </Sheet>
            </Collapsible>
            {owner && (
              <Collapsible id="cliente.lgpd" title="Baixar dados ou excluir cliente" defaultOpen={false}>
                <PrivacyCard customerId={c.id} name={c.name} />
              </Collapsible>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/** Número da ficha: ícone, rótulo e valor. No celular o ícone fica em cima para caber três lado a lado. */
function EditCustomer({ detail, onDone }: { detail: CustomerDetail; onDone: () => void }) {
  const c = detail.customer
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    name: c.name,
    whatsapp: maskPhone(c.whatsapp.replace(/^55/, '')),
    email: c.email,
    cpf: maskCpf(c.cpf),
    birth_date: c.birth_date ?? '',
    accepts_marketing: c.accepts_marketing,
    gender: genderOf(c.gender),
  })
  const save = useMutation({
    mutationFn: () => unwrap(api.PUT('/api/customers/{customer_id}', { params: { path: { customer_id: c.id } }, body: { ...form, gender: form.gender || null } })),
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
      <Field label="E-mail (opcional)" error={emailIssue(form.email)} value={form.email} onChange={(e) => set({ email: e.target.value })} />
      <Field label="CPF (opcional)" error={cpfIssue(form.cpf)} value={form.cpf} onChange={(e) => set({ cpf: maskCpf(e.target.value) })} />
      <Field label="Aniversário (opcional)" type="date" value={form.birth_date} onChange={(e) => set({ birth_date: e.target.value })} />
      <GenderPicker value={form.gender} onChange={(gender) => set({ gender })} />
      <SwitchRow label="Aceita receber promoções" hint="Pelo WhatsApp" checked={form.accepts_marketing} onChange={(accepts_marketing) => set({ accepts_marketing })} />
      <div className="flex gap-2">
        <Button onClick={() => save.mutate()} loading={save.isPending}>Salvar</Button>
        <Button variant="secondary" onClick={onDone}>Cancelar</Button>
      </div>
    </div>
  )
}
