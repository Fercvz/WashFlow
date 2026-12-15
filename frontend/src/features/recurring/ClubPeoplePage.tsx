import { ArrowLeft, ChevronRight, MessageCircle, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { isOwner, useMe } from '@/features/auth/useMe'
import { dateBR, money } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { BottomBar } from '@/shared/ui/BottomBar'
import { Badge, Card, EmptyState, PageLoader } from '@/shared/ui/primitives'
import { useClubCustomers, useLoyalty, usePackagePlans, usePlans } from './api'
import { applyClub, daysSince, matchesCustomer, debtOf, EMPTY_FILTER, inScope, packagesOf, subsOf, usageOf, type ClubFilter, type ClubRow, type ClubScope } from './club'
import { SearchField } from '@/shared/ui/Filters'
import { ClubIcon } from './ClubIcons'
import { FilterBar, FilterSheet, type Names } from './FilterSheet'
import { CLUB_MESSAGE_KEYS, SendMessagesSheet } from './SendMessagesSheet'

const KINDS = { assinatura: 'subscription', pacote: 'package', fidelidade: 'loyalty' } as const

export const clubPeopleHref = (kind: keyof typeof KINDS, id?: string) => `/painel/clube/${kind}${id ? `/${id}` : ''}`

export function useClubNames(): Names {
  const plans = usePlans()
  const packages = usePackagePlans()
  const loyalty = useLoyalty()
  return {
    plans: (plans.data ?? []).map((p) => ({ id: p.id, name: p.name })),
    packages: (packages.data ?? []).map((p) => ({ id: p.id, name: p.name })),
    loyalty: !!loyalty.data?.enabled,
  }
}

export const awayText = (iso: string | null | undefined) => {
  const d = daysSince(iso)
  if (d === null) return 'Nunca veio'
  if (d <= 0) return 'Veio hoje'
  return d === 1 ? 'Veio ontem' : `Veio há ${d} dias`
}

/** Tela inteira com quem está numa assinatura, num pacote ou na fidelidade: filtrar, ver quem
 *  deve e mandar cobrança ou lembrete. */
export function ClubPeoplePage() {
  const { kind = '', id = '' } = useParams()
  const navigate = useNavigate()
  const scopeKind = KINDS[kind as keyof typeof KINDS]
  const scope = useMemo<ClubScope>(() => (scopeKind === 'loyalty' ? { kind: 'loyalty' } : { kind: scopeKind ?? 'subscription', id }), [scopeKind, id])
  const customers = useClubCustomers()
  const names = useClubNames()
  const loyalty = useLoyalty()
  const { data: me } = useMe()
  const [filter, setFilter] = useState<ClubFilter>(EMPTY_FILTER)
  const [filtering, setFiltering] = useState(false)
  const [sending, setSending] = useState(false)
  const [search, setSearch] = useState('')
  const all = useMemo(() => (customers.data ?? []).filter((r) => inScope(r, scope)), [customers.data, scope])
  const rows = useMemo(() => applyClub(all.filter((r) => matchesCustomer(r, search)), filter, scope), [all, filter, scope, search])
  if (customers.isLoading) return <PageLoader />
  const title =
    scope.kind === 'loyalty'
      ? 'Fidelidade'
      : (scope.kind === 'subscription' ? names.plans : names.packages).find((p) => p.id === (scope as { id: string }).id)?.name ?? ''
  const back = scope.kind === 'subscription' ? '/painel/clube' : scope.kind === 'package' ? '/painel/clube?aba=pacotes' : '/painel/clube?aba=fidelidade'
  const debtors = all.filter((r) => debtOf(r) > 0)
  const owing = debtors.reduce((n, r) => n + debtOf(r), 0)
  const owner = isOwner(me)
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 lg:px-8 lg:py-8">
      <button onClick={() => navigate(back)} className="mb-3 flex h-11 items-center gap-2 font-semibold text-slate-500">
        <ArrowLeft className="size-5" /> Clube
      </button>
      <div className="flex items-center gap-3">
        <ClubIcon kind={scopeKind ?? 'subscription'} className="size-10" />
        <h1 className="min-w-0 truncate text-2xl font-extrabold tracking-tight">{title}</h1>
      </div>
      <div className={owner ? 'mt-4 grid grid-cols-2 gap-3' : 'mt-4 grid gap-3'}>
        <Card className="p-4">
          <p className="text-sm text-muted">Pessoas</p>
          <p className="tabular text-2xl font-extrabold">{all.length}</p>
        </Card>
        {owner && <button type="button" onClick={() => setFilter({ ...filter, debt: 'yes', sort: 'debt' })} className="text-left">
          <Card className={owing ? 'p-4 ring-2 ring-orange-200' : 'p-4'}>
            <p className="text-sm text-muted">{debtors.length === 1 ? '1 devendo' : `${debtors.length} devendo`}</p>
            <p className={owing ? 'tabular text-2xl font-extrabold text-orange-700' : 'tabular text-2xl font-extrabold'}>{money(owing)}</p>
          </Card>
        </button>}
      </div>
      <div className="mt-5">
        <FilterBar value={filter} onChange={setFilter} onOpen={() => setFiltering(true)} shown={rows.length} total={all.length} names={names}>
          <SearchField value={search} onChange={setSearch} placeholder="Nome, telefone ou placa" label="Buscar cliente" />
        </FilterBar>
        <p className="mt-2 text-muted">{rows.length === 1 ? '1 pessoa' : `${rows.length} pessoas`}</p>
      </div>
      <Card className="mt-3 divide-y divide-line">
        {rows.length === 0 && <EmptyState icon={<Users className="size-7" />} title={all.length ? 'Ninguém com esse filtro' : 'Ninguém aqui ainda'} />}
        {rows.map((r) => (
          <PersonRow key={r.id} r={r} scope={scope} required={loyalty.data?.washes_required ?? 0} showDebt={owner} />
        ))}
      </Card>
      {owner && rows.length > 0 && (
        <BottomBar>
          <Button size="lg" onClick={() => setSending(true)} icon={<MessageCircle className="size-6" />}>
            Mensagem para {rows.length}
          </Button>
        </BottomBar>
      )}
      <FilterSheet open={filtering} onClose={() => setFiltering(false)} value={filter} onApply={setFilter} rows={all} scope={scope} names={names} manager={owner} />
      <SendMessagesSheet open={sending} onClose={() => setSending(false)} customerIds={rows.map((r) => r.id)} keys={CLUB_MESSAGE_KEYS[scope.kind === 'all' ? 'all' : scope.kind]} />
    </div>
  )
}

function PersonRow({ r, scope, required, showDebt }: { r: ClubRow; scope: ClubScope; required: number; showDebt: boolean }) {
  const debt = showDebt ? debtOf(r) : 0
  const sub = scope.kind === 'subscription' ? subsOf(r).find((s) => s.plan_id === scope.id) : undefined
  const pkg = scope.kind === 'package' ? packagesOf(r).find((p) => p.package_plan_id === scope.id) : undefined
  return (
    <Link to={`/painel/clientes/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 active:bg-slate-100">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 font-bold break-words">{r.name}</span>
          {debt > 0 && <Badge tone="receivable">deve {money(debt)}</Badge>}
          {sub && sub.state === 'ok' && !debt && <Badge tone="done">Em dia</Badge>}
          {r.club?.rewards_available ? <Badge tone="done">Grátis liberada</Badge> : null}
        </div>
        <p className="text-sm text-slate-600">
          {sub && (sub.washes_per_cycle ? `Usou ${sub.used_in_cycle} de ${sub.washes_per_cycle} no mês` : `Usou ${sub.used_in_cycle} no mês`)}
          {sub && ` · ${usageOf(r, scope)} no total`}
          {pkg && `Restam ${pkg.balance} de ${pkg.quantity}${pkg.expires_on ? ` · vale até ${dateBR(pkg.expires_on)}` : ''}`}
          {pkg?.expired && ' · vencido'}
          {scope.kind === 'loyalty' && `${r.club?.stamps ?? 0} de ${required} · faltam ${r.club?.loyalty_missing ?? '?'}`}
        </p>
        <p className="text-sm text-muted">{awayText(r.stats.last_visit)}</p>
      </div>
      <ChevronRight className="size-5 shrink-0 text-slate-300" />
    </Link>
  )
}
