import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, Car, Check, ChevronDown, Gift, Instagram, Pencil, Share2, Sparkles, Star, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, unwrap, type Portal, type PortalExtra, type PortalOrder } from '@/api/client'
import { CarDiagram } from '@/features/orders/CarDiagram'
import { dateBR, firstName, money, phoneBR } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Card, EmptyState, Field, PageLoader, PlateBadge } from '@/shared/ui/primitives'
import { StatusPill } from '@/shared/ui/StatusPill'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'

/** Página do cliente, aberta pelo link pessoal do WhatsApp (sem senha). */
const RECENT = 3

/** Página do cliente; com `history`, a tela com todas as lavagens. */
export function PortalPage({ history = false }: { history?: boolean }) {
  const { slug = '', token = '' } = useParams()
  const base = { params: { path: { slug, token } } }
  const qc = useQueryClient()
  const key = ['portal', slug, token]
  const page = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET('/api/public/{slug}/links/{token}', base)),
    retry: false,
    refetchInterval: 30_000,
  })
  const set = (data: Portal) => qc.setQueryData(key, data)
  const media = (id: string) => `/api/public/${slug}/links/${token}/media/${id}`

  if (page.isLoading) return <PageLoader />
  if (!page.data)
    return (
      <div className="grid min-h-full place-items-center p-6">
        <EmptyState
          icon={<Car className="size-8" />}
          title="Link indisponível"
          text="Este link não existe mais. Peça um novo ao lava-rápido pelo WhatsApp."
        />
      </div>
    )

  const p = page.data
  const home = `/c/${slug}/m/${token}`
  if (history)
    return (
      <div className="min-h-full bg-surface pb-16">
        <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-4 py-2 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center gap-2">
            <Link to={home} className="flex h-11 items-center gap-2 pr-3 font-semibold text-slate-600">
              <ArrowLeft className="size-5" /> Voltar
            </Link>
            <h1 className="text-lg font-bold">Todas as lavagens</h1>
          </div>
        </header>
        <main className="mx-auto flex max-w-2xl flex-col gap-3 px-4 pt-4">
          {p.orders.length === 0 ? (
            <Card className="p-6 text-muted">Nenhuma lavagem ainda.</Card>
          ) : (
            p.orders.map((o) => <OrderRow key={o.id} order={o} media={media} showCar={p.vehicles.length > 1} />)
          )}
        </main>
      </div>
    )
  return (
    <div className="min-h-full bg-surface pb-16">
      <header className="bg-gradient-to-br from-brand-700 via-brand-600 to-aqua-500 px-5 pt-8 pb-20 text-white">
        <div className="mx-auto max-w-2xl">
          <p className="text-sm font-semibold tracking-wide text-white/80 uppercase">{p.shop.name}</p>
          <h1 className="mt-1 text-3xl font-extrabold">Olá, {firstName(p.profile.name)}!</h1>
        </div>
      </header>

      <main className="mx-auto -mt-14 flex max-w-2xl flex-col gap-5 px-4">
        <Card className="grid grid-cols-2 divide-x divide-line p-5 text-center">
          <div>
            <p className="tabular text-3xl font-extrabold">{p.washes}</p>
            <p className="text-sm font-semibold text-muted">{p.washes === 1 ? 'lavagem' : 'lavagens'}</p>
          </div>
          <div>
            <p className="flex flex-wrap justify-center gap-1.5">
              {p.vehicles.map((v) => (
                <PlateBadge key={`${v.plate}${v.model}`} plate={v.plate} size="sm" />
              ))}
            </p>
            <p className="mt-1 text-sm font-semibold text-muted">{p.vehicles.map((v) => v.model).join(', ')}</p>
          </div>
        </Card>

        {(p.shop.google_review_url || p.shop.instagram) && (
          // Avaliar e seguir logo de cara; lado a lado quando cabe.
          <div className="grid gap-2 sm:grid-cols-2">
            {p.shop.google_review_url && (
              <a
                href={p.shop.google_review_url}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-white px-3 text-base font-bold whitespace-nowrap text-amber-700 shadow-card"
              >
                <Star className="size-5 fill-amber-400 text-amber-400" /> Avaliar no Google
              </a>
            )}
            {p.shop.instagram && (
              <a
                href={`https://www.instagram.com/${p.shop.instagram}/`}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-white px-3 text-base font-bold whitespace-nowrap text-pink-700 shadow-card"
              >
                <Instagram className="size-5" /> Seguir no Instagram
              </a>
            )}
          </div>
        )}

        {p.loyalty?.enabled && <LoyaltyStamps card={p.loyalty} />}
        {p.referral_code && <ReferralShare code={p.referral_code} discount={p.referral_discount_cents} shop={p.shop.name} />}

        {p.pending_extras.map((e) => (
          <ExtraOffer key={e.id} extra={e} photo={e.media_id ? media(e.media_id) : null} slug={slug} token={token} onDone={set} />
        ))}

        <section>
          <h2 className="mb-3 px-1 text-lg font-bold">Histórico</h2>
          {p.orders.length === 0 ? (
            <Card className="p-6 text-muted">Nenhuma lavagem ainda.</Card>
          ) : (
            <div className="flex flex-col gap-3">
              {p.orders.slice(0, RECENT).map((o) => (
                <OrderRow key={o.id} order={o} media={media} showCar={p.vehicles.length > 1} />
              ))}
              {p.orders.length > RECENT && (
                <Link
                  to={`${home}/historico`}
                  className="flex min-h-14 items-center justify-center rounded-2xl bg-white text-base font-bold text-brand-700 shadow-card"
                >
                  Ver todos ({p.orders.length})
                </Link>
              )}
            </div>
          )}
        </section>

        <ProfileCard portal={p} slug={slug} token={token} onDone={set} />

        <p className="text-center text-xs text-muted">Este link é pessoal. Não encaminhe para outras pessoas.</p>
      </main>
    </div>
  )
}

function ExtraOffer({
  extra,
  photo,
  slug,
  token,
  onDone,
}: {
  extra: PortalExtra
  photo: string | null
  slug: string
  token: string
  onDone: (p: Portal) => void
}) {
  const toast = useToast()
  const decide = useMutation({
    mutationFn: (approve: boolean) =>
      unwrap(
        api.POST('/api/public/{slug}/links/{token}/extras/{extra_id}/decide', {
          params: { path: { slug, token, extra_id: extra.id } },
          body: { approve },
        }),
      ),
    onSuccess: (data, approve) => {
      onDone(data)
      toast.success(approve ? 'Aprovado! A equipe já foi avisada.' : 'Tudo bem, a equipe foi avisada.')
    },
    onError: (e) => toast.error(e.message),
  })
  return (
    <Card className="overflow-hidden ring-2 ring-brand-200">
      {photo && <img src={photo} alt="Foto do carro" className="max-h-72 w-full object-cover" />}
      <div className="flex flex-col gap-3 p-5">
        <p className="flex items-center gap-2 text-sm font-bold text-brand-700">
          <Sparkles className="size-4" /> Recomendação para o seu {extra.vehicle_model}
        </p>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-xl font-extrabold">{extra.description}</p>
          <p className="tabular text-2xl font-extrabold">{money(extra.price_cents)}</p>
        </div>
        {extra.note && <p className="text-slate-600">{extra.note}</p>}
        <div className="grid grid-cols-2 gap-3">
          <Button size="lg" variant="secondary" className="whitespace-nowrap px-3" disabled={decide.isPending} onClick={() => decide.mutate(false)} icon={<X className="size-5" />}>
            Agora não
          </Button>
          <Button size="lg" variant="success" className="whitespace-nowrap px-3" loading={decide.isPending} onClick={() => decide.mutate(true)} icon={<Check className="size-5" />}>
            Aprovar
          </Button>
        </div>
      </div>
    </Card>
  )
}

function statusOf(o: PortalOrder) {
  if (o.status === 'queued') return <StatusPill kind="waiting">Na fila</StatusPill>
  if (o.status === 'in_progress') return <StatusPill kind="progress">Em andamento</StatusPill>
  if (o.status === 'ready') return <StatusPill kind="ready">Pronto para retirar</StatusPill>
  if (o.payment_status === 'receivable') return <StatusPill kind="receivable">Pagamento pendente</StatusPill>
  return <StatusPill kind="done">Finalizada</StatusPill>
}

function OrderRow({ order: o, media, showCar }: { order: PortalOrder; media: (id: string) => string; showCar: boolean }) {
  const [open, setOpen] = useState(o.status !== 'delivered')
  const hasInspection = o.media.length > 0 || o.damage_points.length > 0
  return (
    <Card className="overflow-hidden">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-start gap-3 p-4 text-left active:bg-slate-50">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold">{dateBR(o.created_at)}</span>
            <span className="whitespace-nowrap">{statusOf(o)}</span>
          </div>
          <p className="mt-1 line-clamp-2 text-[15px] text-slate-600">{o.services.join(' + ')}</p>
          {showCar && (
            <p className="mt-0.5 text-sm text-muted">
              {o.vehicle_model} · {o.plate}
            </p>
          )}
        </div>
        <span className="tabular pt-0.5 font-extrabold">{money(o.total_cents)}</span>
        {hasInspection && <ChevronDown className={clsx('mt-0.5 size-5 shrink-0 text-slate-400 transition', open && 'rotate-180')} />}
      </button>
      {open && hasInspection && (
        <div className="border-t border-line p-4">
          <p className="mb-2 text-sm font-semibold text-slate-700">Inspeção na entrada</p>
          {o.media.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {o.media.map((m) => (
                <a key={m.id} href={media(m.id)} target="_blank" rel="noreferrer" className="relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100">
                  {m.kind === 'video' ? (
                    <video src={media(m.id)} className="size-full object-cover" muted />
                  ) : (
                    <img src={media(m.id)} alt={m.angle ?? 'Foto'} loading="lazy" className="size-full object-cover" />
                  )}
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 px-2 pt-4 pb-1 text-[11px] font-semibold text-white">
                    {m.angle ?? 'Foto'}
                  </span>
                </a>
              ))}
            </div>
          )}
          {o.damage_points.length > 0 && (
            <div className="mt-4 flex flex-wrap items-start gap-4">
              <div className="w-36">
                <CarDiagram marks={o.damage_points} />
              </div>
              <ol className="flex flex-1 flex-col gap-1.5 text-sm">
                {o.damage_points.map((d, i) => (
                  <li key={d.id} className="flex gap-2">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-red-600 text-[11px] font-bold text-white">{i + 1}</span>
                    {d.description}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function ProfileCard({ portal, slug, token, onDone }: { portal: Portal; slug: string; token: string; onDone: (p: Portal) => void }) {
  const [editing, setEditing] = useState(false)
  const p = portal.profile
  return (
    <Card className="p-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">Seus dados</h2>
        <button onClick={() => setEditing(true)} className="flex h-11 items-center gap-1.5 rounded-xl px-3 font-semibold text-brand-700 hover:bg-brand-50">
          <Pencil className="size-4" /> Atualizar
        </button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
        <dt className="text-muted">Nome</dt>
        <dd className="font-medium">{p.name}</dd>
        <dt className="text-muted">WhatsApp</dt>
        <dd className="font-medium">{phoneBR(p.whatsapp)}</dd>
        <dt className="text-muted">E-mail</dt>
        <dd className="truncate font-medium">{p.email}</dd>
        <dt className="text-muted">Aniversário</dt>
        <dd className="font-medium">{dateBR(p.birth_date)}</dd>
        <dt className="text-muted">CPF</dt>
        <dd className="font-medium">{p.cpf_masked}</dd>
      </dl>
      <ProfileSheet key={String(editing)} portal={portal} open={editing} onClose={() => setEditing(false)} slug={slug} token={token} onDone={onDone} />
    </Card>
  )
}

function ProfileSheet({
  portal,
  open,
  onClose,
  slug,
  token,
  onDone,
}: {
  portal: Portal
  open: boolean
  onClose: () => void
  slug: string
  token: string
  onDone: (p: Portal) => void
}) {
  const toast = useToast()
  const [form, setForm] = useState({ ...portal.profile, whatsapp: phoneBR(portal.profile.whatsapp) })
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT('/api/public/{slug}/links/{token}/profile', {
          params: { path: { slug, token } },
          body: {
            name: form.name,
            whatsapp: form.whatsapp,
            email: form.email,
            birth_date: form.birth_date,
            accepts_marketing: form.accepts_marketing,
          },
        }),
      ),
    onSuccess: (data) => {
      onDone(data)
      onClose()
      toast.success('Dados atualizados. Obrigado!')
    },
    onError: (e) => toast.error(e.message),
  })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Atualizar seus dados"
      footer={
        <Button size="lg" block loading={save.isPending} onClick={() => save.mutate()}>
          Salvar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome completo" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
        <Field label="WhatsApp" inputMode="tel" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} autoComplete="tel" />
        <Field label="E-mail" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
        <Field label="Data de nascimento" type="date" value={form.birth_date} onChange={(e) => setForm({ ...form, birth_date: e.target.value })} />
        <label className="flex min-h-12 items-center gap-3 font-medium">
          <input
            type="checkbox"
            className="size-6 accent-brand-600"
            checked={form.accepts_marketing}
            onChange={(e) => setForm({ ...form, accepts_marketing: e.target.checked })}
          />
          Quero receber promoções pelo WhatsApp
        </label>
        <p className="text-sm text-muted">O CPF só pode ser corrigido no lava-rápido.</p>
      </div>
    </Sheet>
  )
}

type Loyalty = NonNullable<Portal['loyalty']>

/** Cartela de carimbos: cada lavagem paga vale um carimbo. */
function LoyaltyStamps({ card }: { card: Loyalty }) {
  const filled = Math.min(card.stamps, card.required)
  return (
    <Card className="p-5">
      <p className="flex items-center gap-2 text-lg font-bold">
        <Gift className="size-5 text-brand-600" /> Cartão fidelidade
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {Array.from({ length: card.required }, (_, i) => (
          <span
            key={i}
            className={clsx(
              'grid size-10 place-items-center rounded-full text-sm font-bold',
              i < filled ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-400 ring-1 ring-line',
            )}
          >
            {i < filled ? <Check className="size-5" strokeWidth={3} /> : i + 1}
          </span>
        ))}
      </div>
      {card.rewards_available > 0 ? (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 font-semibold text-emerald-800">
          Você tem {card.rewards_available === 1 ? 'um prêmio' : `${card.rewards_available} prêmios`}: {card.reward_name ?? 'lavagem grátis'}. É só avisar na próxima visita.
        </p>
      ) : (
        <p className="mt-3 text-muted">
          Faltam {card.required - filled} para ganhar {card.reward_name ?? 'uma lavagem grátis'}.
        </p>
      )}
    </Card>
  )
}

/** Código de indicação: o amigo ganha desconto na primeira visita e o cliente também. */
function ReferralShare({ code, discount, shop }: { code: string; discount: number; shop: string }) {
  const text = `Conheça o ${shop}! Informe meu código ${code} na primeira lavagem${discount ? ` e ganhe ${money(discount)} de desconto na próxima` : ''}.`
  return (
    <Card className="flex flex-col gap-3 p-5">
      <p className="text-lg font-bold">Indique um amigo</p>
      <p className="text-muted">
        Seu código: <span className="tabular rounded-lg bg-slate-100 px-2 py-1 font-mono text-lg font-bold text-ink">{code}</span>
      </p>
      {discount > 0 && <p className="text-muted">Quando seu amigo vier pela primeira vez com o seu código, vocês dois ganham {money(discount)} de desconto na próxima lavagem.</p>}
      <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
        <Button variant="secondary" size="lg" block icon={<Share2 className="size-5 text-emerald-600" />}>
          Enviar pelo WhatsApp
        </Button>
      </a>
    </Card>
  )
}
