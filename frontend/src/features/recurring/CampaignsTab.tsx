import clsx from 'clsx'
import { CheckCircle2, MessageCircle, Megaphone, Plus, Send, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useMe } from '@/features/auth/useMe'
import { useCampaign, useCampaignActions, useCampaigns, type CampaignFilter } from '@/features/insights/api'
import { openWhatsApp } from '@/features/orders/api'
import { dateBR, dateTime, money, parseMoney } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { BottomBar } from '@/shared/ui/BottomBar'
import { MessageEditor, MessagePreview } from '@/shared/ui/MessageEditor'
import { Badge, Card, EmptyState, Field, PageLoader } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { AudiencePicker, type AudienceValue } from './AudiencePicker'
import { useClubFields, usePackagePlans, usePlans } from './api'
import { ClubIcon } from './ClubIcons'
import { ConfirmSend } from './ConfirmSend'

/** Campanhas: público pelo clube ou pelas visitas, mensagem sem chaves e envio um a um. */
export function CampaignsTab({ inactiveDays }: { inactiveDays: number | null }) {
  const list = useCampaigns()
  const [creating, setCreating] = useState(!!inactiveDays)
  const [open, setOpen] = useState<string | null>(null)
  if (list.isLoading) return <PageLoader />
  return (
    <div className="flex flex-col gap-4">
      <BottomBar>
        <Button size="lg" icon={<Plus className="size-6" />} onClick={() => setCreating(true)}>
          Nova campanha
        </Button>
      </BottomBar>
      <OnSale />
      {(list.data ?? []).length === 0 && (
        <Card>
          <EmptyState icon={<Megaphone className="size-7" />} title="Nenhuma campanha ainda" />
        </Card>
      )}
      {(list.data ?? []).map((c) => (
        <button key={c.id} onClick={() => setOpen(c.id)} className="text-left">
          <Card className="flex flex-col gap-2 p-4 transition hover:ring-brand-200 sm:p-5">
            <div className="min-w-0">
              <p className="text-lg font-bold">{c.name}</p>
              <p className="text-sm text-muted">
                {dateBR(c.created_at)} · {c.created_by}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge tone="progress">
                {c.sent} de {c.recipients} enviadas
              </Badge>
              <Badge tone="ready">{c.returned} voltaram</Badge>
            </div>
          </Card>
        </button>
      ))}
      <NewCampaign open={creating} inactiveDays={inactiveDays} onClose={() => setCreating(false)} onCreated={(id) => setOpen(id)} />
      <CampaignSheet id={open} onClose={() => setOpen(null)} />
    </div>
  )
}

/** O que está à venda: lembra o dono do que oferecer a quem ainda não é do clube. */
function OnSale() {
  const plans = usePlans()
  const packages = usePackagePlans()
  const subs = (plans.data ?? []).filter((p) => p.active && p.prices.length)
  const pkgs = (packages.data ?? []).filter((p) => p.active)
  if (!subs.length && !pkgs.length) return null
  const from = (cents: number[]) => (Math.min(...cents) === Math.max(...cents) ? money(cents[0]!) : `a partir de ${money(Math.min(...cents))}`)
  return (
    <Card className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
      {subs.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 font-bold">
            <ClubIcon kind="subscription" /> Assinaturas à venda
          </p>
          {subs.map((p) => (
            <p key={p.id} className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="min-w-0 break-words">{p.name}</span>
              <span className="tabular shrink-0 text-right font-semibold">
                {from(p.prices.map((x) => x.price_cents)).replace('a partir de ', 'desde ')}/mês
              </span>
            </p>
          ))}
        </div>
      )}
      {pkgs.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 font-bold">
            <ClubIcon kind="package" /> Pacotes à venda
          </p>
          {pkgs.map((p) => (
            <p key={p.id} className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="min-w-0 break-words">{p.name}</span>
              <span className="tabular shrink-0 font-semibold">{money(p.price_cents)}</span>
            </p>
          ))}
        </div>
      )}
    </Card>
  )
}

const intOrNull = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.floor(Number(v.replace(/\D/g, '')) || 0)))

/** Públicos da campanha. Os do clube que são cobrança ou lembrete (service) vão também para quem
 *  não aceitou promoções; as ofertas, só para quem aceitou. */
export const AUDIENCES = [
  {
    key: 'none',
    group: 'club',
    label: 'Sem assinatura e sem pacote',
    name: 'Convite para o clube',
    message:
      'Olá, {nome}! Você ainda não faz parte do clube do {lava-rápido}. Confira:\n{assinaturas}\n{pacotes}\nQuer saber mais? É só responder esta mensagem.',
  },
  {
    key: 'no_subscription',
    group: 'club',
    label: 'Sem assinatura',
    name: 'Convite para assinatura',
    message:
      'Olá, {nome}! Você ainda não faz parte de nenhuma assinatura do {lava-rápido}.\nCom a assinatura seu carro fica sempre limpo e sai mais em conta:\n{assinaturas}\nQuer saber mais? É só responder esta mensagem.',
  },
  {
    key: 'no_package',
    group: 'club',
    label: 'Sem pacote',
    name: 'Pacotes promocionais',
    message: 'Olá, {nome}! Confira nossos pacotes promocionais no {lava-rápido}:\n{pacotes}\nQuer garantir o seu? É só responder esta mensagem.',
  },
  {
    key: 'subscriber',
    group: 'club',
    service: true,
    label: 'Assinantes',
    name: 'Lembrete da assinatura',
    message: 'Olá, {nome}! Sua assinatura {plano} do {lava-rápido} está te esperando.\nAinda restam {restam} neste mês.\nAgende pelo link: {agendar}',
  },
  {
    key: 'package',
    group: 'club',
    service: true,
    label: 'Com pacote',
    name: 'Lembrete do pacote',
    message: 'Olá, {nome}! Você ainda tem {saldo} no pacote {pacote} do {lava-rápido}.\nVale até {validade}.\nQue tal agendar a próxima? {agendar}',
  },
  {
    key: 'near',
    group: 'club',
    service: true,
    label: 'Perto da lavagem grátis',
    name: 'Faltam poucas para a grátis',
    message: 'Olá, {nome}! Faltam {faltam} para você ganhar {prêmio} no {lava-rápido}.\nTe esperamos!\nAgende pelo link: {agendar}',
  },
  {
    key: 'debtor',
    group: 'club',
    service: true,
    label: 'Devendo',
    name: 'Cobrança',
    message: 'Olá, {nome}! Consta um valor em aberto de {devendo} no {lava-rápido}.\nPode pagar por Pix ou na próxima visita. Qualquer dúvida, é só chamar!',
  },
  {
    key: 'all',
    group: 'visits',
    label: 'Todos',
    name: 'Novidade para todos',
    message: 'Olá, {nome}! Tem novidade no {lava-rápido}: esta semana preparamos uma condição especial para você. Quer agendar?',
  },
  {
    key: 'inactive',
    group: 'visits',
    label: 'Sumidos',
    name: 'Volta, sumido',
    message: 'Olá, {nome}! Faz tempo que seu carro não vem ao {lava-rápido} e estamos com saudade. Esta semana tem condição especial para você. Quer agendar?',
  },
  {
    key: 'birthday',
    group: 'visits',
    label: 'Aniversariantes',
    name: 'Aniversariantes',
    message: 'Olá, {nome}! O {lava-rápido} deseja um feliz aniversário! De presente, sua próxima lavagem tem um desconto especial. Quer agendar?',
  },
  {
    key: 'washes',
    group: 'visits',
    label: 'Mais lavagens',
    name: 'Clientes fiéis',
    message: 'Olá, {nome}! Obrigado por ser cliente fiel do {lava-rápido}. Preparamos uma condição especial só para você. Quer agendar?',
  },
  {
    key: 'spent',
    group: 'visits',
    label: 'Mais gastaram',
    name: 'Melhores clientes',
    message: 'Olá, {nome}! Você está entre os nossos melhores clientes no {lava-rápido} e tem um presente esperando na próxima visita. Quer agendar?',
  },
  {
    key: 'visit',
    group: 'visits',
    label: 'Visitaram entre datas',
    name: 'Visitaram no período',
    message: 'Olá, {nome}! Obrigado pela visita ao {lava-rápido}. Que tal deixar o carro brilhando de novo? Esta semana tem condição especial. Quer agendar?',
  },
] as const
export type Audience = (typeof AUDIENCES)[number]['key']
export type AudienceValues = { days: string; birthday: string; washes: string; spent: string; from: string; to: string; missing: string }

const CLUB_KEYS = ['none', 'no_subscription', 'no_package', 'subscriber', 'package', 'debtor'] as const
const isService = (k: Audience) => AUDIENCES.some((a) => a.key === k && 'service' in a && a.service)

/** Só o filtro do público escolhido vale; os outros ficam vazios. */
export function audienceFilters(kind: Audience, v: AudienceValues): CampaignFilter {
  return {
    min_washes: kind === 'washes' ? intOrNull(v.washes) : null,
    min_spent_cents: kind === 'spent' && v.spent.trim() ? parseMoney(v.spent) : null,
    inactive_days: kind === 'inactive' ? intOrNull(v.days) : null,
    birthday_within_days: kind === 'birthday' ? intOrNull(v.birthday) : null,
    visited_from: kind === 'visit' ? v.from || null : null,
    visited_to: kind === 'visit' ? v.to || null : null,
    club: (CLUB_KEYS as readonly string[]).includes(kind) ? (kind as CampaignFilter['club']) : null,
    loyalty_missing_max: kind === 'near' ? intOrNull(v.missing) : null,
    service_message: isService(kind),
  }
}

const audienceOf = (k: Audience) => AUDIENCES.find((a) => a.key === k)!

function AudiencePills({ group, value, onChange }: { group: 'club' | 'visits'; value: Audience; onChange: (k: Audience) => void }) {
  return (
    <div role="radiogroup" aria-label={group === 'club' ? 'Clube' : 'Visitas'} className="flex flex-wrap gap-2">
      {AUDIENCES.filter((a) => a.group === group).map((a) => (
        <button
          key={a.key}
          type="button"
          role="radio"
          aria-checked={value === a.key}
          onClick={() => onChange(a.key)}
          className={clsx(
            'h-12 rounded-xl px-4 text-[15px] font-semibold transition active:scale-[0.98]',
            value === a.key ? 'bg-brand-600 text-white' : 'bg-white text-slate-700 ring-1 ring-line',
          )}
        >
          {a.label}
        </button>
      ))}
    </div>
  )
}

function NewCampaign({ open, inactiveDays, onClose, onCreated }: { open: boolean; inactiveDays: number | null; onClose: () => void; onCreated: (id: string) => void }) {
  const actions = useCampaignActions()
  const fields = useClubFields()
  const { data: me } = useMe()
  const toast = useToast()
  const first: Audience = inactiveDays ? 'inactive' : 'no_subscription'
  const [kind, setKind] = useState<Audience>(first)
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string>(audienceOf(first).message)
  const [values, setValues] = useState<AudienceValues>({
    days: inactiveDays ? String(inactiveDays) : '60',
    birthday: '7',
    washes: '5',
    spent: '300,00',
    from: '',
    to: '',
    missing: '2',
  })
  const setV = (p: Partial<AudienceValues>) => setValues((v) => ({ ...v, ...p }))
  // Trocar o público troca o texto, a não ser que o dono já tenha escrito o dele.
  const pickKind = (k: Audience) => {
    const edited = !AUDIENCES.some((a) => a.message === message)
    setKind(k)
    if (!edited) setMessage(audienceOf(k).message)
  }
  const [who, setWho] = useState<AudienceValue>({ gender: '', vehicle_type_ids: [] })
  const filters = { ...audienceFilters(kind, values), gender: who.gender || null, vehicle_type_ids: who.vehicle_type_ids }
  const key = JSON.stringify(filters)
  const preview = actions.preview
  // Mostra quantos recebem enquanto o dono ajusta os filtros.
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => preview.mutate(JSON.parse(key) as CampaignFilter), 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, open])

  const create = () =>
    actions.create.mutate(
      { name: name.trim() || audienceOf(kind).name, message, filters },
      {
        onSuccess: (c) => {
          toast.success(`Campanha criada para ${c.recipients} ${c.recipients === 1 ? 'cliente' : 'clientes'}.`)
          setConfirming(false)
          onClose()
          onCreated(c.id)
        },
        onError: (e) => toast.error(e.message),
      },
    )
  const count = preview.data?.count
  const [confirming, setConfirming] = useState(false)
  return (
    <Sheet
      open={open}
      onClose={() => (setConfirming(false), onClose())}
      title="Nova campanha"
      wide
      footer={
        confirming && count ? (
          <ConfirmSend count={count} loading={actions.create.isPending} onConfirm={create} onBack={() => setConfirming(false)} />
        ) : (
          <Button size="lg" block onClick={() => setConfirming(true)} disabled={!count || message.trim().length < 5} icon={<Megaphone className="size-5" />}>
            {count ? `Enviar para ${count} ${count === 1 ? 'cliente' : 'clientes'}` : 'Ninguém com estes filtros'}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-2">
          <p className="text-sm font-bold tracking-wide text-slate-500 uppercase">Clube</p>
          <AudiencePills group="club" value={kind} onChange={pickKind} />
        </section>
        <section className="flex flex-col gap-2">
          <p className="text-sm font-bold tracking-wide text-slate-500 uppercase">Visitas</p>
          <AudiencePills group="visits" value={kind} onChange={pickKind} />
        </section>
        {kind === 'near' && <Field inline label="Faltam no máximo (lavagens)" inputMode="numeric" value={values.missing} onChange={(e) => setV({ missing: e.target.value })} />}
        {kind === 'inactive' && <Field inline label="Sem visita há pelo menos (dias)" inputMode="numeric" value={values.days} onChange={(e) => setV({ days: e.target.value })} />}
        {kind === 'birthday' && <Field inline label="Aniversário nos próximos (dias)" inputMode="numeric" value={values.birthday} onChange={(e) => setV({ birthday: e.target.value })} />}
        {kind === 'washes' && <Field inline label="Lavagens, no mínimo" inputMode="numeric" value={values.washes} onChange={(e) => setV({ washes: e.target.value })} />}
        {kind === 'spent' && <Field inline label="Gasto total, no mínimo (R$)" inputMode="decimal" value={values.spent} onChange={(e) => setV({ spent: e.target.value })} />}
        {kind === 'visit' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Última visita de" type="date" value={values.from} onChange={(e) => setV({ from: e.target.value })} />
            <Field label="Última visita até" type="date" value={values.to} onChange={(e) => setV({ to: e.target.value })} />
          </div>
        )}
        <AudiencePicker value={who} onChange={setWho} />
        <Card className="flex items-center gap-3 bg-brand-50 p-4 text-brand-800 shadow-none">
          <Users className="size-6 shrink-0" />
          <p className="font-semibold">
            {preview.isPending && count === undefined ? 'Contando…' : `${count ?? 0} ${count === 1 ? 'cliente recebe' : 'clientes recebem'}`}
            {preview.data && preview.data.sample.length > 0 && (
              <span className="block text-sm font-normal">
                {preview.data.sample
                  .slice(0, 4)
                  .map((p) => p.name)
                  .join(', ')}
                {preview.data.count > 4 ? '…' : ''}
              </span>
            )}
          </p>
        </Card>
        <section className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-slate-700">Mensagem</p>
          <MessageEditor value={message} onChange={setMessage} fields={fields.data ?? []} shopName={me?.tenant.name} />
        </section>
        <Field label="Nome da campanha (opcional)" placeholder={audienceOf(kind).name} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
    </Sheet>
  )
}

/** Envio um a um: o botão grande já abre o WhatsApp do próximo da fila. */
export function CampaignSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useCampaign(id)
  const { data: me } = useMe()
  const actions = useCampaignActions()
  const toast = useToast()
  const c = q.data
  const send = (recipientId: string, url: string) => {
    openWhatsApp(url)
    if (!c) return
    actions.markSent.mutate(
      { campaignId: c.id, recipientId },
      { onSuccess: () => void q.refetch(), onError: (e) => toast.error(e.message) },
    )
  }
  const next = c?.people.find((p) => !p.sent_at)
  return (
    <Sheet
      open={!!id}
      onClose={onClose}
      title={c?.name ?? 'Campanha'}
      wide
      footer={
        c &&
        (next ? (
          <Button block size="lg" variant="success" onClick={() => send(next.id, next.whatsapp_url)} icon={<Send className="size-5" />}>
            Enviar para {next.name.split(' ')[0]} ({c.sent + 1} de {c.recipients})
          </Button>
        ) : (
          <p className="text-center font-semibold text-emerald-700">Todas enviadas</p>
        ))
      }
    >
      {!c ? (
        <PageLoader />
      ) : (
        <div className="flex flex-col gap-4">
          <MessagePreview body={c.message} shopName={me?.tenant.name} />
          <p className="text-muted">
            {c.sent} de {c.recipients} enviadas · {c.returned} voltaram em até 30 dias
          </p>
          <Card className="divide-y divide-line">
            {c.people.map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="text-sm text-muted">{p.sent_at ? `Enviada ${dateTime(p.sent_at)}${p.sent_by ? ` · ${p.sent_by}` : ''}` : 'Ainda não enviada'}</p>
                </div>
                {p.returned && (
                  <Badge tone="ready">
                    <CheckCircle2 className="size-3.5" /> Voltou
                  </Badge>
                )}
                <Button variant={p.sent_at ? 'secondary' : 'primary'} onClick={() => send(p.id, p.whatsapp_url)} icon={<MessageCircle className="size-5" />}>
                  {p.sent_at ? 'De novo' : 'Enviar'}
                </Button>
              </div>
            ))}
          </Card>
        </div>
      )}
    </Sheet>
  )
}
