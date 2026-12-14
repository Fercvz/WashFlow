import { CheckCircle2, MessageCircle, Megaphone, Plus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { openWhatsApp } from '@/features/orders/api'
import { dateBR, dateTime, money, parseMoney } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { BottomBar } from '@/shared/ui/BottomBar'
import { Badge, Card, EmptyState, Field, PageLoader } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { AudiencePicker, type AudienceValue } from '@/features/recurring/AudiencePicker'
import { useCampaign, useCampaignActions, useCampaigns, type CampaignFilter } from './api'

/** Lista de campanhas, criação pelos filtros e envio um a um pelo WhatsApp. */
export function CampaignsTab({ inactiveDays }: { inactiveDays: number | null }) {
  const list = useCampaigns()
  const [creating, setCreating] = useState(!!inactiveDays)
  const [open, setOpen] = useState<string | null>(null)
  if (list.isLoading) return <PageLoader />
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">Só recebem clientes que aceitaram promoções. O envio é um a um, pelo seu WhatsApp.</p>
      <BottomBar>
        <Button size="lg" icon={<Plus className="size-6" />} onClick={() => setCreating(true)}>
          Nova campanha
        </Button>
      </BottomBar>
      {(list.data ?? []).length === 0 && (
        <Card>
          <EmptyState icon={<Megaphone className="size-7" />} title="Nenhuma campanha ainda" text="Escolha quem recebe pelos filtros e mande a mensagem pelo WhatsApp." />
        </Card>
      )}
      {(list.data ?? []).map((c) => (
        <button key={c.id} onClick={() => setOpen(c.id)} className="text-left">
          <Card className="flex flex-wrap items-center gap-4 p-5 transition hover:ring-brand-200">
            <div className="min-w-0 flex-1">
              <p className="text-lg font-bold">{c.name}</p>
              <p className="text-sm text-muted">
                {dateBR(c.created_at)} · {c.created_by}
              </p>
            </div>
            <Badge tone="progress">
              {c.sent} de {c.recipients} enviadas
            </Badge>
            <Badge tone="ready">{c.returned} voltaram</Badge>
          </Card>
        </button>
      ))}
      <NewCampaign open={creating} inactiveDays={inactiveDays} onClose={() => setCreating(false)} onCreated={(id) => setOpen(id)} />
      <CampaignSheet id={open} onClose={() => setOpen(null)} />
    </div>
  )
}

const intOrNull = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.floor(Number(v.replace(/\D/g, '')) || 0)))

export const AUDIENCES = [
  {
    key: 'all',
    label: 'Todos os clientes',
    name: 'Novidade para todos',
    message: 'Olá, {nome}! Tem novidade no {lava-rápido}: esta semana preparamos uma condição especial para você. Quer agendar?',
  },
  {
    key: 'inactive',
    label: 'Sem visita há pelo menos',
    name: 'Volta, sumido',
    message: 'Olá, {nome}! Faz tempo que seu carro não vem ao {lava-rápido} e estamos com saudade. Esta semana tem condição especial para você. Quer agendar?',
  },
  {
    key: 'birthday',
    label: 'Aniversário',
    name: 'Aniversariantes',
    message: 'Olá, {nome}! O {lava-rápido} deseja um feliz aniversário! De presente, sua próxima lavagem tem um desconto especial. Quer agendar?',
  },
  {
    key: 'washes',
    label: 'Lavagens, no mínimo',
    name: 'Clientes fiéis',
    message: 'Olá, {nome}! Obrigado por ser cliente fiel do {lava-rápido}. Preparamos uma condição especial só para você. Quer agendar?',
  },
  {
    key: 'spent',
    label: 'Gasto total, no mínimo',
    name: 'Melhores clientes',
    message: 'Olá, {nome}! Você está entre os nossos melhores clientes no {lava-rápido} e tem um presente esperando na próxima visita. Quer agendar?',
  },
  {
    key: 'visit',
    label: 'Última visita entre datas',
    name: 'Visitaram no período',
    message: 'Olá, {nome}! Obrigado pela visita ao {lava-rápido}. Que tal deixar o carro brilhando de novo? Esta semana tem condição especial. Quer agendar?',
  },
] as const
export type Audience = (typeof AUDIENCES)[number]['key']
export type AudienceValues = { days: string; birthday: string; washes: string; spent: string; from: string; to: string }

/** Só o filtro do público escolhido vale; os outros ficam vazios. */
export function audienceFilters(kind: Audience, v: AudienceValues): CampaignFilter {
  return {
    min_washes: kind === 'washes' ? intOrNull(v.washes) : null,
    min_spent_cents: kind === 'spent' && v.spent.trim() ? parseMoney(v.spent) : null,
    inactive_days: kind === 'inactive' ? intOrNull(v.days) : null,
    birthday_within_days: kind === 'birthday' ? intOrNull(v.birthday) : null,
    visited_from: kind === 'visit' ? v.from || null : null,
    visited_to: kind === 'visit' ? v.to || null : null,
  }
}

const audienceOf = (k: Audience) => AUDIENCES.find((a) => a.key === k)!

function NewCampaign({ open, inactiveDays, onClose, onCreated }: { open: boolean; inactiveDays: number | null; onClose: () => void; onCreated: (id: string) => void }) {
  const actions = useCampaignActions()
  const toast = useToast()
  const [kind, setKind] = useState<Audience>(inactiveDays ? 'inactive' : 'all')
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string>(audienceOf(inactiveDays ? 'inactive' : 'all').message)
  const [values, setValues] = useState<AudienceValues>({
    days: inactiveDays ? String(inactiveDays) : '60',
    birthday: '7',
    washes: '5',
    spent: '300,00',
    from: '',
    to: '',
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
          onClose()
          onCreated(c.id)
        },
        onError: (e) => toast.error(e.message),
      },
    )
  const count = preview.data?.count
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Nova campanha"
      wide
      footer={
        <Button size="lg" block onClick={create} loading={actions.create.isPending} disabled={!count || message.trim().length < 5} icon={<Megaphone className="size-5" />}>
          {count ? `Criar para ${count} ${count === 1 ? 'cliente' : 'clientes'}` : 'Ninguém com estes filtros'}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-slate-700">Para quem é a campanha?</span>
          <select
            value={kind}
            onChange={(e) => pickKind(e.target.value as Audience)}
            className="h-12 rounded-xl bg-white px-4 text-base font-semibold ring-1 ring-line focus:ring-2 focus:ring-brand-500"
          >
            {AUDIENCES.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        {kind === 'inactive' && (
          <Field label="Sem visita há pelo menos (dias)" inputMode="numeric" placeholder="Ex.: 60" value={values.days} onChange={(e) => setV({ days: e.target.value })} />
        )}
        {kind === 'birthday' && (
          <Field label="Aniversário nos próximos (dias)" inputMode="numeric" placeholder="Ex.: 7" value={values.birthday} onChange={(e) => setV({ birthday: e.target.value })} />
        )}
        {kind === 'washes' && (
          <Field label="Lavagens, no mínimo" inputMode="numeric" placeholder="Ex.: 5" value={values.washes} onChange={(e) => setV({ washes: e.target.value })} />
        )}
        {kind === 'spent' && (
          <Field label="Gasto total, no mínimo (R$)" inputMode="decimal" placeholder="Ex.: 300,00" value={values.spent} onChange={(e) => setV({ spent: e.target.value })} />
        )}
        {kind === 'visit' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Última visita de" type="date" value={values.from} onChange={(e) => setV({ from: e.target.value })} />
            <Field label="Última visita até" type="date" value={values.to} onChange={(e) => setV({ to: e.target.value })} />
          </div>
        )}
        <AudiencePicker value={who} onChange={setWho} />
        <Card className="flex items-center gap-3 bg-brand-50 p-4 text-brand-800 shadow-none">
          <Users className="size-6" />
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
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-slate-700">Mensagem</span>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={4}
            className="rounded-xl bg-white px-4 py-3 text-base ring-1 ring-line focus:ring-2 focus:ring-brand-500 focus:outline-none"
          />
          <span className="text-sm text-muted">Use {'{nome}'} para o primeiro nome e {'{lava-rápido}'} para o nome do seu lava-rápido.</span>
        </label>
        <Field label="Nome da campanha (opcional)" placeholder={audienceOf(kind).name} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
    </Sheet>
  )
}

function CampaignSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useCampaign(id)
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
  return (
    <Sheet open={!!id} onClose={onClose} title={c?.name ?? 'Campanha'} wide>
      {!c ? (
        <PageLoader />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="rounded-xl bg-slate-50 px-4 py-3 whitespace-pre-line text-slate-700">{c.message}</p>
          <p className="text-muted">
            {c.sent} de {c.recipients} enviadas · {c.returned} voltaram em até 30 dias
            {c.filters.min_spent_cents ? ` · gasto mínimo ${money(c.filters.min_spent_cents)}` : ''}
          </p>
          <Card className="divide-y divide-line">
            {c.people.map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="text-sm text-muted">
                    {p.sent_at ? `Enviada ${dateTime(p.sent_at)}${p.sent_by ? ` · ${p.sent_by}` : ''}` : 'Ainda não enviada'}
                  </p>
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
