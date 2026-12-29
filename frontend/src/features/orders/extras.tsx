import clsx from 'clsx'
import { Check, Clock3, MessageCircle, Plus, Trash2, Undo2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { uploadMedia, type Extra, type Order } from '@/api/client'
import { money } from '@/lib/format'
import { otherCents, otherMissing, type OtherService } from '@/features/tablet/entry/draft'
import { OtherCard } from '@/features/tablet/entry/OtherCard'
import { Button } from '@/shared/ui/Button'
import { Badge, TextArea } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { messages, useCatalog, useOrderActions } from './api'
import { useWhatsApp } from './useWhatsApp'
import { CaptureButton, type Captured } from './inspection'

export function ExtraStatusBadge({ status }: { status: Extra['status'] }) {
  if (status === 'pending')
    return (
      <Badge tone="neutral">
        <Clock3 className="size-3.5" /> Aguardando o cliente
      </Badge>
    )
  if (status === 'approved')
    return (
      <Badge tone="done">
        <Check className="size-3.5" /> Aprovado
      </Badge>
    )
  if (status === 'declined') return <Badge tone="danger">Recusado</Badge>
  return <Badge tone="neutral">Retirado</Badge>
}

const editableOrder = (order: Order) => order.status === 'queued' || order.status === 'in_progress' || order.status === 'ready'

/** Serviço a mais: o lavador sugere, o cliente aprova pelo link e o valor entra sozinho na OS. */
export function SuggestExtra({ order, className }: { order: Order; className: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        <Plus className="size-5 shrink-0" /> Sugerir serviço extra
      </button>
      <ExtraSheet key={order.version} order={order} open={open} onClose={() => setOpen(false)} />
    </>
  )
}

/** Os serviços sugeridos e a resposta do cliente. */
export function ExtrasList({ order }: { order: Order }) {
  const actions = useOrderActions()
  const toast = useToast()
  const sendWhatsApp = useWhatsApp()
  const editable = editableOrder(order)
  const visible = order.extras.filter((e) => e.status !== 'withdrawn')
  if (visible.length === 0) return null
  const fail = (e: Error) => toast.error(e.message)

  return (
    <div className="mt-2 border-t border-line pt-3">
      <h3 className="text-sm font-semibold text-muted">Serviço extra</h3>
      <ul className="divide-y divide-line">
        {visible.map((e) => (
          <li key={e.id} className="flex flex-col gap-3 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1 font-semibold">{e.description}</span>
              <span className="tabular font-bold">{money(e.price_cents)}</span>
              <ExtraStatusBadge status={e.status} />
            </div>
            {e.note && <p className="text-sm text-slate-600">{e.note}</p>}
            {e.status === 'pending' && editable && (
              <div className="grid grid-cols-2 gap-2 [&>*]:!gap-1.5 [&>*]:!px-1.5 [&>*]:!text-sm [&_svg]:shrink-0">
                {order.customer_whatsapp && (
                  <Button
                    size="lg"
                    variant="secondary"
                    onClick={() => messages.extra(e.id).then((m) => sendWhatsApp(m.whatsapp_url)).catch(fail)}
                    icon={<MessageCircle className="size-5 text-emerald-600" />}
                  >
                    Reenviar
                  </Button>
                )}
                <Button
                  size="lg"
                  variant="success"
                  loading={actions.decideExtra.isPending}
                  onClick={() =>
                    actions.decideExtra.mutate(
                      { id: order.id, extraId: e.id, approve: true },
                      { onSuccess: () => toast.success(`${e.description} entrou na OS.`), onError: fail },
                    )
                  }
                  icon={<Check className="size-5" />}
                >
                  Cliente aprovou
                </Button>
                <Button
                  size="lg"
                  variant="ghost"
                  onClick={() =>
                    actions.decideExtra.mutate({ id: order.id, extraId: e.id, approve: false }, { onError: fail })
                  }
                  icon={<X className="size-5" />}
                >
                  Recusou
                </Button>
                <Button
                  size="lg"
                  variant="ghost"
                  onClick={() => actions.withdrawExtra.mutate({ id: order.id, extraId: e.id }, { onError: fail })}
                  icon={<Undo2 className="size-5" />}
                >
                  Desistir
                </Button>
              </div>
            )}
            {e.decided_by && e.status !== 'pending' && <p className="text-xs text-muted">Respondido por {e.decided_by}</p>}
          </li>
        ))}
      </ul>
    </div>
  )
}

function ExtraSheet({ order, open, onClose }: { order: Order; open: boolean; onClose: () => void }) {
  const catalog = useCatalog()
  const actions = useOrderActions()
  const toast = useToast()
  const sendWhatsApp = useWhatsApp()
  const [serviceId, setServiceId] = useState<string | null>(null)
  const [other, setOther] = useState<OtherService | null>(null) // digitado na hora, no lugar de um do catálogo
  const ready = other ? !otherMissing(other) : !!serviceId
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<Captured | null>(null)
  const [sending, setSending] = useState(false)

  const options = useMemo(() => {
    const onOrder = new Set(order.items.map((i) => i.service_id))
    const pending = new Set(order.extras.filter((e) => e.status === 'pending').map((e) => e.service_id))
    return (catalog.data?.services ?? []).filter(
      (s) => s.active && s.prices[order.vehicle_type_id] != null && !onOrder.has(s.id) && !pending.has(s.id),
    )
  }, [catalog.data, order])

  const send = async () => {
    if (!ready) return
    setSending(true)
    try {
      const media = photo ? await uploadMedia(order.id, photo.blob, photo.fileName, 'Serviço extra', null) : null
      const res = await actions.proposeExtra.mutateAsync({
        id: order.id,
        ...(other ? { description: other.name.trim(), price_cents: otherCents(other) } : { service_id: serviceId }),
        note: note.trim() || null,
        media_id: media?.id ?? null,
      })
      onClose()
      sendWhatsApp(res.whatsapp_url, res.whatsapp_url ? 'Pedido pronto. Envie pelo WhatsApp.' : 'Sugestão salva. Pergunte ao cliente e registre a resposta.')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Sugerir serviço extra"
      wide
      footer={
        <Button size="lg" block disabled={!ready} loading={sending} onClick={send} icon={order.customer_whatsapp ? <MessageCircle className="size-6" /> : <Check className="size-6" />}>
          {order.customer_whatsapp ? 'Enviar para o cliente aprovar' : 'Salvar sugestão'}
        </Button>
      }
    >
      <OtherCard
        other={other}
        ready="Pronto para sugerir"
        onChange={(next) => {
          setOther(next)
          setServiceId(null)
        }}
      />
      {options.length > 0 && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {options.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setServiceId(s.id)
                setOther(null)
              }}
              className={clsx(
                'flex min-h-16 items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left ring-1 transition',
                serviceId === s.id ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white ring-line hover:ring-brand-300',
              )}
            >
              <span className="text-lg font-semibold">{s.name}</span>
              <span className="tabular text-lg font-extrabold">{money(s.prices[order.vehicle_type_id] ?? 0)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <CaptureButton compact label={photo ? 'Trocar foto' : 'Foto do problema'} done={!!photo} onCaptured={setPhoto} />
        {photo && (
          <div className="relative">
            <img src={photo.preview} alt="Foto para o cliente" className="h-24 rounded-xl object-cover" />
            <button
              type="button"
              onClick={() => setPhoto(null)}
              className="absolute -top-2 -right-2 grid size-10 place-items-center rounded-full bg-red-600 text-white shadow-md ring-2 ring-white"
              aria-label="Apagar foto"
            >
              <Trash2 className="size-5" />
            </button>
          </div>
        )}
      </div>
      <div className="mt-4">
        <TextArea
          label="Recado para o cliente (opcional)"
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex.: a pintura do capô está opaca; o polimento devolve o brilho."
        />
      </div>
    </Sheet>
  )
}
