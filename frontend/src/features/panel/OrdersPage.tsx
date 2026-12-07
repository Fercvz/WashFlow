import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ClipboardList, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, unwrap } from '@/api/client'
import { StatusBadge } from '@/features/orders/OrderDetail'
import { dateTime, money } from '@/lib/format'
import { Card, EmptyState, PageLoader, PlateBadge } from '@/shared/ui/primitives'

const FILTERS = [
  { key: 'all', label: 'Todas' },
  { key: 'open', label: 'No pátio' },
  { key: 'receivable', label: 'A receber' },
  { key: 'cancelled', label: 'Canceladas' },
] as const
type FilterKey = (typeof FILTERS)[number]['key']

/** Início do dia (data local) em UTC, para o filtro de datas. */
const dayStart = (day: string, plusDays = 0) => {
  const d = new Date(`${day}T00:00:00`)
  d.setDate(d.getDate() + plusDays)
  return d.toISOString()
}

export function OrdersPage() {
  const [filter, setFilter] = useState<FilterKey>('all')
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 300)
    return () => clearTimeout(t)
  }, [text])
  const query = useQuery({
    queryKey: ['orders', filter, search, from, to],
    queryFn: async () => {
      const params = {
        limit: 100,
        q: search || undefined,
        date_from: from ? dayStart(from) : undefined,
        date_to: to ? dayStart(to, 1) : undefined,
        payment_status: filter === 'receivable' ? ('receivable' as const) : undefined,
        status: filter === 'cancelled' ? ('cancelled' as const) : undefined,
      }
      const list = await unwrap(api.GET('/api/orders', { params: { query: params } }))
      return filter === 'open' ? list.filter((o) => o.status === 'in_progress' || o.status === 'ready') : list
    },
  })

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-3xl font-extrabold tracking-tight">Ordens de serviço</h1>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-line">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={clsx('h-10 rounded-lg px-4 text-sm font-semibold', filter === f.key ? 'bg-brand-600 text-white' : 'text-slate-600')}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex h-12 min-w-64 flex-1 items-center gap-2 rounded-xl bg-white px-4 ring-1 ring-line focus-within:ring-2 focus-within:ring-brand-500">
          <Search className="size-5 shrink-0 text-slate-400" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Buscar por cliente, placa ou carro"
            aria-label="Buscar por cliente, placa ou carro"
            className="w-full font-semibold"
          />
          {text && (
            <button onClick={() => setText('')} aria-label="Limpar busca" className="text-slate-400">
              <X className="size-5" />
            </button>
          )}
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-500">De</span>
          <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="h-12 rounded-xl bg-white px-3 ring-1 ring-line" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-slate-500">Até</span>
          <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="h-12 rounded-xl bg-white px-3 ring-1 ring-line" />
        </label>
        {(from || to) && (
          <button onClick={() => (setFrom(''), setTo(''))} className="h-12 rounded-xl px-3 font-semibold text-brand-700">
            Limpar datas
          </button>
        )}
      </div>

      <div className="mt-5">
        {query.isLoading ? (
          <PageLoader />
        ) : !query.data?.length ? (
          <EmptyState icon={<ClipboardList className="size-7" />} title="Nenhuma OS encontrada" />
        ) : (
          <Card className="divide-y divide-line">
            {query.data.map((o) => (
              <Link key={o.id} to={`/painel/os/${o.id}`} className="flex flex-wrap items-center gap-4 px-5 py-4 hover:bg-slate-50">
                <PlateBadge plate={o.plate} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">
                    {o.vehicle_model} · {o.customer_name}
                  </p>
                  <p className="truncate text-sm text-muted">
                    OS {o.number} · {dateTime(o.created_at)} · {o.services.join(' + ')}
                  </p>
                </div>
                <StatusBadge order={o} />
                <span className="tabular w-28 text-right font-bold">{money(o.total_cents)}</span>
              </Link>
            ))}
          </Card>
        )}
      </div>
    </div>
  )
}
