import clsx from 'clsx'
import { Check, Pencil, Send } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useMe } from '@/features/auth/useMe'
import { useCampaignActions } from '@/features/insights/api'
import { Button } from '@/shared/ui/Button'
import { MessageEditor, MessagePreview } from '@/shared/ui/MessageEditor'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { useClubFields, useTemplates } from './api'
import { CampaignSheet } from './CampaignsTab'
import { ConfirmSend } from './ConfirmSend'

/** Mensagens prontas do clube, na ordem em que aparecem para escolher. */
export const CLUB_MESSAGE_KEYS = {
  subscription: ['subscription_use', 'debt'],
  package: ['package_use', 'debt'],
  loyalty: ['loyalty_progress', 'reward_ready'],
  all: ['loyalty_progress', 'offer_subscriptions', 'offer_packages', 'debt', 'subscription_use', 'package_use', 'reward_ready'],
} as const

const CUSTOM = 'custom'

/**
 * Enviar uma mensagem pronta para os clientes escolhidos: escolhe o texto, ajusta se quiser
 * e vira uma lista de envio (um toque abre o WhatsApp de cada um, e o app conta quem voltou).
 */
export function SendMessagesSheet({
  open,
  onClose,
  customerIds,
  keys,
}: {
  open: boolean
  onClose: () => void
  customerIds: string[]
  keys: readonly string[]
}) {
  const templates = useTemplates()
  const fields = useClubFields()
  const actions = useCampaignActions()
  const { data: me } = useMe()
  const toast = useToast()
  const [key, setKey] = useState<string>(keys[0] ?? CUSTOM)
  const [body, setBody] = useState('')
  const [campaign, setCampaign] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [editing, setEditing] = useState(false)
  const options = keys.map((k) => templates.data?.find((t) => t.key === k)).filter((t) => !!t)
  const chosen = options.find((t) => t.key === key)
  const service = !!chosen?.service
  useEffect(() => {
    if (open && chosen) setBody(chosen.body)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, open, templates.data])
  const filters = { customer_ids: customerIds, service_message: service }
  const preview = actions.preview
  const fkey = JSON.stringify(filters)
  useEffect(() => {
    if (open && customerIds.length) preview.mutate(JSON.parse(fkey))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fkey, open])
  const count = preview.data?.count
  const left = count === undefined ? 0 : customerIds.length - count
  const create = () =>
    actions.create.mutate(
      {
        name: `${chosen?.label ?? 'Mensagem'} · ${new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`,
        message: body,
        filters,
      },
      {
        onSuccess: (c) => {
          setConfirming(false)
          onClose()
          setCampaign(c.id)
        },
        onError: (e) => toast.error(e.message),
      },
    )
  return (
    <>
      <Sheet
        open={open}
        onClose={() => (setConfirming(false), onClose())}
        title={customerIds.length === 1 ? 'Enviar para 1 cliente' : `Enviar para ${customerIds.length} clientes`}
        wide
        footer={
          confirming && count ? (
            <ConfirmSend count={count} loading={actions.create.isPending} onConfirm={create} onBack={() => setConfirming(false)} />
          ) : (
          <div className="flex flex-col gap-2">
            {left > 0 && <p className="text-center text-sm font-semibold text-orange-700">{left === 1 ? '1 não aceita promoções e fica de fora' : `${left} não aceitam promoções e ficam de fora`}</p>}
            <Button block size="lg" disabled={!count || body.trim().length < 5} onClick={() => setConfirming(true)} icon={<Send className="size-5" />}>
              {count ? `Enviar para ${count}` : 'Ninguém para receber'}
            </Button>
          </div>
          )
        }
      >
        <div className="flex flex-col gap-5">
          <div role="radiogroup" aria-label="Mensagem pronta" className="flex flex-col gap-2">
            {[...options.map((t) => ({ key: t.key, label: t.label })), { key: CUSTOM, label: 'Escrever outra' }].map((o) => (
              <button
                key={o.key}
                type="button"
                role="radio"
                aria-checked={key === o.key}
                onClick={() => {
                  setKey(o.key)
                  setEditing(o.key === CUSTOM)
                  if (o.key === CUSTOM) setBody('Olá, {nome}! ')
                }}
                className={clsx(
                  'flex h-14 items-center gap-3 rounded-xl px-4 text-left font-semibold transition',
                  key === o.key ? 'bg-brand-600 text-white' : 'bg-white text-slate-700 ring-1 ring-line',
                )}
              >
                {key === o.key && <Check className="size-5" strokeWidth={3} />}
                {o.label}
              </button>
            ))}
          </div>
          {editing ? (
            <MessageEditor value={body} onChange={setBody} fields={fields.data ?? []} shopName={me?.tenant.name} />
          ) : (
            <div className="flex flex-col gap-2">
              <MessagePreview body={body} shopName={me?.tenant.name} />
              <Button variant="ghost" className="self-start" onClick={() => setEditing(true)} icon={<Pencil className="size-4" />}>
                Mudar o texto
              </Button>
            </div>
          )}
        </div>
      </Sheet>
      <CampaignSheet id={campaign} onClose={() => setCampaign(null)} />
    </>
  )
}
