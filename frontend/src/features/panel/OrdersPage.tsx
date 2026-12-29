import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Car, ChevronRight, CircleDollarSign, ClipboardList, Droplets, ListChecks, User, UserCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, unwrap, type OrderCard } from '@/api/client'
import { useCatalog } from '@/features/orders/api'
import { StatusBadge } from '@/features/orders/OrderDetail'
import { dateTime, money } from '@/lib/format'
import { DataTable, type Column } from '@/shared/ui/DataTable'
import { EmptyState, PageLoader, PlateBadge } from '@/shared/ui/primitives'
import type { Filters, Range } from '@/shared/ui/tableFilters'

const ORDER_LIMIT = 500

/** Situação da OS numa palavra só, a mesma do selo colorido. */
export function situation(o: Pick<OrderCard, 'status' | 'payment_status'>): string {
  if (o.status === 'cancelled') return 'cancelled'
  if (o.status === 'queued') return 'queued'
  if (o.status === 'in_progress') return 'in_progress'
  if (o.status === 'ready') return 'ready'
  return o.payment_status === 'receivable' ? 'receivable' : 'done'
}

/** Início do dia (data local) em UTC, para o filtro de datas no servidor. */
export const dayStart = (day: string, plusDays = 0) => {
  const d = new Date(`${day}T00:00:00`)
  d.setDate(d.getDate() + plusDays)
  return d.toISOString()
}

const baseColumns: Column<OrderCard>[] = [
  { key: 'number', title: 'OS', value: (o) => o.number, minWidth: 56, render: (o) => <span className="font-bold">{o.number}</span> },
  {
    key: 'created_at',
    title: 'Entrada',
    value: (o) => o.created_at,
    filter: { kind: 'dateRange' },
    filterTitle: 'Data de entrada',
    remote: true,
    minWidth: 124,
    render: (o) => <span className="whitespace-nowrap">{dateTime(o.created_at)}</span>,
  },
  {
    key: 'vehicle',
    title: 'Placa e carro',
    value: (o) => `${o.plate ?? ''} ${o.vehicle_model} ${o.vehicle_color}`,
    filter: { kind: 'text', placeholder: 'Placa ou modelo' },
    filterIcon: <Car />,
    filterOrder: 3,
    minWidth: 150,
    render: (o) => (
      <span className="flex items-center gap-2 whitespace-nowrap">
        <PlateBadge plate={o.plate} size="sm" />
        <span>{o.vehicle_model}</span>
      </span>
    ),
  },
  { key: 'customer', title: 'Cliente', value: (o) => o.customer_name, filter: { kind: 'text', placeholder: 'Nome do cliente' }, filterIcon: <User />, filterOrder: 2, minWidth: 130, render: (o) => <span className="font-semibold">{o.customer_name}</span> },
  { key: 'services', title: 'Serviços', value: (o) => o.services.join(' + '), list: (o) => o.services, filter: { kind: 'multi', options: [], all: 'Todos os serviços' }, filterIcon: <Droplets />, filterOrder: 1, minWidth: 140, render: (o) => <span className="text-slate-700">{o.services.join(' + ')}</span> },
  { key: 'employee', title: 'Atendido por', value: (o) => o.employee_name, filter: { kind: 'text', placeholder: 'Nome do funcionário' }, filterIcon: <UserCheck />, filterOrder: 5, minWidth: 100 },
  {
    key: 'situation',
    title: 'Situação',
    value: situation,
    filter: {
      kind: 'select',
      all: 'Todas as situações',
      options: [
        { value: 'queued', label: 'Na fila' },
        { value: 'in_progress', label: 'Em andamento' },
        { value: 'ready', label: 'Pronta' },
        { value: 'receivable', label: 'Pagamento pendente' },
        { value: 'done', label: 'Finalizada' },
        { value: 'cancelled', label: 'Cancelada' },
      ],
    },
    filterIcon: <ListChecks />,
    filterOrder: 4,
    minWidth: 120,
    render: (o) => <StatusBadge order={o} />,
  },
  {
    key: 'total',
    title: 'Total',
    value: (o) => o.total_cents / 100,
    filter: { kind: 'numberRange' },
    filterIcon: <CircleDollarSign />,
    filterOrder: 6,
    align: 'right',
    minWidth: 96,
    render: (o) => <span className="tabular font-bold whitespace-nowrap">{money(o.total_cents)}</span>,
  },
]

/** Serviços da lista do filtro: os do cadastro e os que aparecem nas OS (ex.: "Outros", desativados). */
export function serviceOptions(orders: Pick<OrderCard, 'services'>[], catalog: string[]): string[] {
  return [...new Set([...catalog, ...orders.flatMap((o) => o.services)])].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

/** OS no celular: placa, número e total; carro e situação; cliente; data e serviços. */
function OrderCardRow({ o }: { o: OrderCard }) {
  const d = new Date(o.created_at)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <PlateBadge plate={o.plate} size="sm" />
        <span className="text-muted">OS {o.number}</span>
        <span className="tabular ml-auto shrink-0 text-lg font-extrabold">{money(o.total_cents)}</span>
        <ChevronRight className="-mr-1 size-5 shrink-0 text-slate-400" />
      </div>
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate font-bold">
          {o.vehicle_model} {o.vehicle_color && <span className="font-medium text-muted">· {o.vehicle_color}</span>}
        </p>
        <StatusBadge order={o} />
      </div>
      <p className="truncate text-slate-600">{o.customer_name}</p>
      <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
        <span className="tabular flex shrink-0 items-center gap-1.5">
          <CalendarDays className="size-4 text-slate-400" />
          {d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} · {d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </span>
        <span className="min-w-0 truncate">{o.services.join(' + ')}</span>
      </div>
    </div>
  )
}

/** Busca rápida do celular: placa, cliente ou número da OS. */
export function matchesOrderSearch(o: Pick<OrderCard, 'plate' | 'customer_name' | 'number'>, text: string): boolean {
  const q = text.trim().toLowerCase()
  if (!q) return true
  const plain = q.replace(/[^a-z0-9]/g, '')
  return (
    (plain.length > 0 && (o.plate ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').includes(plain)) ||
    o.customer_name.toLowerCase().includes(q) ||
    String(o.number) === q.replace(/^os\s*#?/, '')
  )
}

export function OrdersPage() {
  const navigate = useNavigate()
  const [filters, setFilters] = useState<Filters>({})
  const [search, setSearch] = useState('')
  const dates = (filters.created_at as Range | undefined) ?? {}
  const query = useQuery({
    queryKey: ['orders', 'table', dates.from ?? '', dates.to ?? ''],
    queryFn: () =>
      unwrap(
        api.GET('/api/orders', {
          params: {
            query: {
              limit: ORDER_LIMIT,
              date_from: dates.from ? dayStart(dates.from) : undefined,
              date_to: dates.to ? dayStart(dates.to, 1) : undefined,
            },
          },
        }),
      ),
    placeholderData: (prev) => prev,
  })
  const catalog = useCatalog()
  const columns = useMemo(() => {
    const names = (catalog.data?.services ?? []).filter((s) => s.active).map((s) => s.name)
    const options = serviceOptions(query.data ?? [], names)
    return baseColumns.map((c) => (c.filter?.kind === 'multi' ? { ...c, filter: { ...c.filter, options } } : c))
  }, [catalog.data, query.data])

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 lg:px-8 lg:py-8">
      <div>
        {query.isLoading ? (
          <PageLoader />
        ) : (
          <DataTable
            rows={(query.data ?? []).filter((o) => matchesOrderSearch(o, search))}
            mobileSearch={{
              value: search,
              onChange: setSearch,
              placeholder: 'Placa, cliente ou OS',
              count: (n) => (n === 1 ? '1 ordem de serviço' : `${n} ordens de serviço`),
              apply: (n) => (n === null ? 'Ver ordens' : `Ver ${n} OS`),
            }}
            columns={columns}
            rowKey={(o) => o.id}
            filters={filters}
            onFiltersChange={setFilters}
            onRowClick={(o) => navigate(`/painel/os/${o.id}`)}
            mobileCard={(o) => <OrderCardRow o={o} />}
            empty={<EmptyState icon={<ClipboardList className="size-7" />} title="Nenhuma OS com esses filtros" />}
            footer={
              (query.data?.length ?? 0) >= ORDER_LIMIT
                ? `Mostrando as ${ORDER_LIMIT} OS mais recentes. Use as datas de entrada para ver as anteriores.`
                : undefined
            }
          />
        )}
      </div>
    </div>
  )
}
