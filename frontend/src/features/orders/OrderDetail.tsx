import clsx from 'clsx'
import {
  Gift,
  ArrowLeft,
  Ban,
  CircleCheckBig,
  FileText,
  HandCoins,
  Heart,
  KeyRound,
  MessageCircle,
  Package,
  Percent,
  Pencil,
  RotateCcw,
  Trash2,
  TriangleAlert,
  User,
  Wallet,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, unwrap, type Order } from '@/api/client'
import { isOwner, isStaff, useMe } from '@/features/auth/useMe'
import { StepServices } from '@/features/tablet/entry/StepServices'
import { toggleService } from '@/features/tablet/entry/draft'
import { centsToInput, dayBR, money, PAYMENT_LABELS, parseMoney, phoneBR } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Badge, Card, PageLoader, PlateBadge, TextArea } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'
import { openWhatsApp, useCatalog, useEmployees, useOrder, useOrderActions } from './api'
import { CarDiagram } from './CarDiagram'
import { ExtrasCard } from './extras'
import { CaptureButton, DamageSheet } from './inspection'
import { PaymentSheet } from './PaymentSheet'
import { useUploads } from './uploads'
import { useQuickActions } from './useQuickActions'

export function StatusBadge({ order }: { order: Pick<Order, 'status' | 'payment_status'> & { deleted_at?: string | null } }) {
  if (order.deleted_at) return <Badge tone="danger">Excluída</Badge>
  if (order.status === 'cancelled') return <Badge tone="danger">Cancelada</Badge>
  if (order.status === 'in_progress') return <Badge tone="progress">Em andamento</Badge>
  if (order.status === 'ready') return <Badge tone="ready">Pronta</Badge>
  if (order.payment_status === 'receivable') return <Badge tone="receivable">A receber</Badge>
  return <Badge tone="neutral">Finalizada</Badge>
}

/** Nome do arquivo que o servidor mandou ("ABC1D23 10-12-2026.pdf"). */
export function fileNameFrom(disposition: string | null, fallback: string) {
  const star = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  if (star) return decodeURIComponent(star)
  return disposition?.match(/filename="([^"]+)"/i)?.[1] ?? fallback
}

async function sharePdf(order: Order) {
  const res = await fetch(`/api/orders/${order.id}/report.pdf`, { credentials: 'include' })
  if (!res.ok) throw new Error('report')
  const blob = await res.blob()
  const name = fileNameFrom(res.headers.get('Content-Disposition'), `OS ${order.number}.pdf`)
  const file = new File([blob], name, { type: 'application/pdf' })
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: `Inspeção OS ${order.number}` }).catch(() => undefined)
  } else {
    window.open(URL.createObjectURL(blob), '_blank')
  }
}

export function OrderDetail({ backTo }: { backTo: string }) {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { data: me } = useMe()
  const staff = isStaff(me)
  const owner = isOwner(me)
  const order = useOrder(id)
  const catalog = useCatalog()
  const employees = useEmployees()
  const actions = useOrderActions()
  const uploads = useUploads()
  const quick = useQuickActions()
  const toast = useToast()
  const [sheet, setSheet] = useState<null | 'services' | 'discount' | 'cancel' | 'settle' | 'delete'>(null)
  const [damageAt, setDamageAt] = useState<{ x: number; y: number } | null>(null)

  if (order.isLoading || !order.data) return <PageLoader />
  const o = order.data
  const open = o.status === 'in_progress' || o.status === 'ready'
  const pendingUploads = uploads.tasks.filter((t) => t.orderId === o.id && t.status !== 'done')
  const fail = (e: Error) => toast.error(e.message)

  return (
    <div className={clsx('mx-auto max-w-6xl px-4 py-5 sm:px-5 sm:py-6 lg:px-8', o.status === 'in_progress' && 'pb-28 sm:pb-28')}>
      {o.status === 'in_progress' && (
        // Pronto no rodapé, na largura toda: fácil de alcançar com o polegar.
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:px-5">
          <Button size="lg" variant="success" block className="mx-auto max-w-3xl" loading={quick.readyBusy} onClick={() => quick.markReady(o)} icon={<CircleCheckBig className="size-6" />}>
            Pronto
          </Button>
        </div>
      )}
      <button onClick={() => navigate(backTo)} className="mb-4 flex h-11 items-center gap-2 font-semibold text-slate-500">
        <ArrowLeft className="size-5" /> Voltar
      </button>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-slate-50 to-white p-4 sm:gap-5 sm:p-6">
          <span className="sm:hidden">
            <PlateBadge plate={o.plate} />
          </span>
          <span className="hidden sm:inline-flex">
            <PlateBadge plate={o.plate} size="lg" />
          </span>
          <div className="order-last w-full min-w-0 sm:order-none sm:w-auto sm:flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge order={o} />
              <span className="text-sm font-semibold text-slate-400">OS {o.number}</span>
              {o.cancel_pending && (
                <Badge tone="receivable">
                  <TriangleAlert className="size-3.5" /> Cancelamento pedido
                </Badge>
              )}
            </div>
            <p className="mt-1 truncate text-lg font-extrabold sm:text-2xl">
              {o.vehicle_model} <span className="font-semibold text-muted">· {o.vehicle_color}</span>
            </p>
            <div className="mt-1 flex flex-col gap-0.5 text-slate-600 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
              <span className="flex flex-wrap items-center gap-x-1.5">
                <User className="size-4 shrink-0" /> {o.customer_name}
                {staff && <span className="text-muted">· {phoneBR(o.customer_whatsapp)}</span>}
              </span>
              <span>Atendido por {o.employee_name}</span>
              <span className="text-muted">Entrada {dayBR(o.created_at)}</span>
            </div>
          </div>
          <div className="ml-auto text-right">
            <p className="text-sm font-semibold text-muted">Total</p>
            <p className="tabular text-3xl font-extrabold sm:text-4xl">{money(o.total_cents)}</p>
          </div>
        </div>

        {o.status === 'ready' && (
          <div className="flex flex-wrap gap-3 border-t border-line p-4 sm:p-5">
              <>
                <Button size="xl" className="flex-1" onClick={() => quick.openPay(o)} icon={<HandCoins className="size-7" />}>
                  Pago e retirado
                </Button>
                <Button
                  size="xl"
                  variant="secondary"
                  onClick={() =>
                    unwrap(api.GET('/api/orders/{order_id}/ready-message', { params: { path: { order_id: o.id } } }))
                      .then((res) => openWhatsApp(res.whatsapp_url))
                      .catch(fail)
                  }
                  icon={<MessageCircle className="size-7 text-emerald-600" />}
                >
                  Reenviar aviso
                </Button>
              </>
          </div>
        )}
        {o.status === 'delivered' && o.payment_status === 'receivable' && staff && (
          <div className="flex flex-wrap items-center gap-3 border-t border-line bg-orange-50/60 p-5">
            <p className="flex-1 font-semibold text-orange-800">O cliente levou o carro sem pagar. Quando ele pagar, registre aqui.</p>
            <Button variant="warning" size="lg" onClick={() => setSheet('settle')} icon={<Wallet className="size-5" />}>
              Receber
            </Button>
          </div>
        )}
        {o.status === 'delivered' && (
          <div className="flex border-t border-line p-4 sm:p-5">
            <Button size="lg" variant="secondary" className="flex-1 sm:flex-none" onClick={() => quick.thank(o.id)} icon={<Heart className="size-5 text-rose-500" />}>
              Agradecer no WhatsApp
            </Button>
          </div>
        )}
        {o.status === 'cancelled' && !o.deleted_at && (
          <p className="border-t border-line bg-red-50 p-5 font-medium text-red-700">Cancelada: {o.cancel_reason}</p>
        )}
        {o.deleted_at && (
          <p className="border-t border-line bg-red-50 p-5 font-medium text-red-700">Excluída em {dayBR(o.deleted_at)}</p>
        )}
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="flex flex-col gap-6">
          <Card className="p-4 sm:p-6">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg font-bold">Serviços e produtos</h2>
              {open && (
                <button onClick={() => setSheet('services')} className="grid size-11 place-items-center rounded-xl text-brand-700 hover:bg-brand-50" aria-label="Alterar serviços">
                  <Pencil className="size-5" />
                </button>
              )}
            </div>
            <ul className="divide-y divide-line">
              {o.items.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="flex items-center gap-2 font-medium">
                    {i.kind === 'product' && <Package className="size-4 text-slate-400" />}
                    {i.quantity > 1 && <span className="text-muted">{i.quantity}×</span>} {i.description}
                  </span>
                  <span className="tabular font-semibold">{money(i.total_cents)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-col gap-1.5 border-t border-dashed border-line pt-3">
              {o.discount_cents > 0 && (
                <p className="flex justify-between text-orange-700">
                  <span>Desconto (por {o.discount_by})</span>
                  <span className="tabular font-semibold">− {money(o.discount_cents)}</span>
                </p>
              )}
              <p className="flex justify-between text-lg font-extrabold">
                <span>Total</span>
                <span className="tabular">{money(o.total_cents)}</span>
              </p>
              {o.payment && (
                <p className="text-sm text-muted">Pago no {PAYMENT_LABELS[o.payment.method]}</p>
              )}
            </div>
            {open && (
              <Button variant="ghost" className="mt-3" onClick={() => setSheet('discount')} icon={<Percent className="size-4" />}>
                {o.discount_cents ? 'Mudar desconto' : 'Dar desconto'}
              </Button>
            )}
            {open && <ReferralReward order={o} />}
          </Card>

          <ExtrasCard order={o} />

          <Card className="p-4 sm:p-6">
            <h2 className="mb-3 text-lg font-bold">Fotos e vídeos</h2>
            <div className={clsx('flex gap-2', o.media.length + pendingUploads.length > 0 && 'mb-4')}>
              {open && (
                <>
                  <CaptureButton
                    compact
                    label="Foto"
                    className="h-16 flex-1 flex-col gap-1 px-2 text-sm sm:h-12 sm:flex-none sm:flex-row sm:gap-2 sm:px-4 sm:text-base"
                    onCaptured={(c) => uploads.enqueue(o.id, [{ blob: c.blob, fileName: c.fileName, angle: 'Outra', actor: null, preview: c.preview }])}
                  />
                  <CaptureButton
                    compact
                    video
                    label="Vídeo"
                    className="h-16 flex-1 flex-col gap-1 px-2 text-sm sm:h-12 sm:flex-none sm:flex-row sm:gap-2 sm:px-4 sm:text-base"
                    onCaptured={(c) => uploads.enqueue(o.id, [{ blob: c.blob, fileName: c.fileName, angle: 'Vídeo', actor: null, preview: c.preview }])}
                  />
                </>
              )}
              <button
                type="button"
                onClick={() => sharePdf(o).catch(() => toast.error('Não foi possível gerar o relatório.'))}
                className="flex h-16 flex-1 flex-col items-center justify-center gap-1 rounded-2xl bg-white px-2 text-sm font-semibold whitespace-nowrap text-slate-700 shadow-sm ring-1 ring-line transition active:scale-[0.98] sm:h-12 sm:flex-none sm:flex-row sm:gap-2 sm:px-4 sm:text-base"
              >
                <FileText className="size-6 sm:size-5" /> Relatório PDF
              </button>
            </div>
            {o.media.length + pendingUploads.length > 0 && (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {o.media.map((m) => (
                  <a key={m.id} href={`/api/media/${m.id}`} target="_blank" rel="noreferrer" className="relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100">
                    {m.kind === 'video' ? (
                      <video src={`/api/media/${m.id}`} className="size-full object-cover" muted />
                    ) : (
                      <img src={`/api/media/${m.id}`} alt={m.angle ?? 'Foto'} loading="lazy" className="size-full object-cover" />
                    )}
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 px-2 pt-4 pb-1 text-xs font-semibold text-white">{m.angle ?? 'Foto'}</span>
                  </a>
                ))}
                {pendingUploads.map((t) => (
                  <div key={t.id} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-200">
                    <img src={t.preview} alt="" className="size-full object-cover opacity-60" />
                    <div className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-white/60">
                      <div className={clsx('h-full', t.status === 'failed' ? 'bg-red-500' : 'bg-brand-600')} style={{ width: `${Math.round(t.progress * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card className="p-4 sm:p-6">
            <h2 className="mb-2 text-lg font-bold">Danos registrados</h2>
            <div className="flex justify-center">
              <div className="w-full max-w-[260px]">
                <CarDiagram marks={o.damage_points} onTap={open ? (x, y) => setDamageAt({ x, y }) : undefined} />
              </div>
            </div>
            <ol className="mt-3 flex flex-col gap-1.5">
              {o.damage_points.map((d, i) => (
                <li key={d.id} className="flex items-center gap-2">
                  <span className="grid size-6 place-items-center rounded-full bg-red-600 text-xs font-bold text-white">{i + 1}</span>
                  <span className="flex-1">{d.description}</span>
                  {open && (
                    <button onClick={() => actions.deleteDamage.mutate({ pointId: d.id, orderId: o.id }, { onError: fail })} className="text-sm font-semibold text-red-600">
                      Remover
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </Card>
          {(o.belongings || o.key_tag || o.notes) && (
            <Card className="flex flex-col gap-2 p-4 sm:p-6">
              {o.key_tag && (
                <p className="flex items-center gap-2 text-lg font-bold">
                  <KeyRound className="size-5 text-brand-600" /> Ficha da chave nº {o.key_tag}
                </p>
              )}
              {o.belongings && <p><strong>Pertences:</strong> {o.belongings}</p>}
              {o.notes && <p><strong>Observações:</strong> {o.notes}</p>}
            </Card>
          )}
          {open && (
            <div className="flex flex-wrap gap-3">
              {o.status === 'ready' && (
                <Button variant="secondary" onClick={() => actions.undoReady.mutate({ id: o.id, version: o.version }, { onError: fail })} icon={<RotateCcw className="size-4" />}>
                  Voltar para em andamento
                </Button>
              )}
              {!o.cancel_pending && (
                <Button variant="danger" onClick={() => setSheet('cancel')} icon={<Ban className="size-4" />}>
                  {staff ? 'Cancelar OS' : 'Pedir cancelamento'}
                </Button>
              )}
            </div>
          )}
          {staff && o.status === 'delivered' && (
            <Button
              variant="secondary"
              onClick={() => actions.undoPay.mutate({ id: o.id, version: o.version }, { onSuccess: () => toast.success('Pagamento desfeito. A OS voltou para Pronta.'), onError: fail })}
              icon={<RotateCcw className="size-4" />}
            >
              Corrigir pagamento
            </Button>
          )}
          {owner && !o.deleted_at && (
            <Button variant="danger" className="self-start" onClick={() => setSheet('delete')} icon={<Trash2 className="size-4" />}>
              Excluir OS
            </Button>
          )}
        </div>
      </div>

      <PaymentSheet open={!!quick.paying} onClose={quick.closePay} onPick={quick.pay} total={o.total_cents} plate={o.plate} busy={quick.payBusy} orderId={o.id} />
      <PaymentSheet
        open={sheet === 'settle'}
        onClose={() => setSheet(null)}
        allowLater={false}
        total={o.total_cents}
        plate={o.plate}
        busy={actions.settle.isPending}
        onPick={(m) =>
          m !== 'later' &&
          actions.settle.mutate(
            { id: o.id, method: m },
            { onSuccess: () => (setSheet(null), toast.success('Pagamento recebido.')), onError: fail },
          )
        }
      />
      <DamageSheet
        open={!!damageAt}
        onClose={() => setDamageAt(null)}
        onSave={(text) => damageAt && actions.addDamage.mutate({ id: o.id, ...damageAt, description: text }, { onError: fail })}
      />
      {catalog.data && (
        <ServicesSheet key={`s${o.version}`} order={o} open={sheet === 'services'} onClose={() => setSheet(null)} />
      )}
      <DiscountSheet key={`d${o.version}`} order={o} open={sheet === 'discount'} onClose={() => setSheet(null)} employees={staff ? [] : (employees.data ?? [])} />
      <CancelSheet order={o} staff={staff} open={sheet === 'cancel'} onClose={() => setSheet(null)} />
      <DeleteSheet order={o} open={sheet === 'delete'} onClose={() => setSheet(null)} onDone={() => navigate(backTo)} />
    </div>
  )
}

function ServicesSheet({ order, open, onClose }: { order: Order; open: boolean; onClose: () => void }) {
  const catalog = useCatalog()
  const actions = useOrderActions()
  const toast = useToast()
  const [services, setServices] = useState(() => order.items.filter((i) => i.kind === 'service').map((i) => i.service_id!))
  const [products, setProducts] = useState<Record<string, number>>(() =>
    Object.fromEntries(order.items.filter((i) => i.kind === 'product').map((i) => [i.product_id!, i.quantity])),
  )
  if (!catalog.data) return null
  const save = () =>
    actions.items.mutate(
      {
        id: order.id,
        version: order.version,
        items: [
          ...services.map((id) => ({ kind: 'service' as const, service_id: id, quantity: 1 })),
          ...Object.entries(products).filter(([, q]) => q > 0).map(([id, q]) => ({ kind: 'product' as const, product_id: id, quantity: q })),
        ],
      },
      { onSuccess: () => (onClose(), toast.success('Serviços atualizados.')), onError: (e) => toast.error(e.message) },
    )
  return (
    <Sheet open={open} onClose={onClose} title="Alterar serviços" wide footer={<Button size="lg" block onClick={save} loading={actions.items.isPending} disabled={!services.length}>Salvar</Button>}>
      <StepServices
        catalog={catalog.data}
        vehicleTypeId={order.vehicle_type_id}
        card={null}
        selected={services}
        products={products}
        onToggle={(id) => setServices((s) => toggleService(s, id, catalog.data.services))}
        onProduct={(id, q) => setProducts((p) => ({ ...p, [id]: q }))}
      />
    </Sheet>
  )
}

function DiscountSheet({ order, open, onClose, employees }: { order: Order; open: boolean; onClose: () => void; employees: { id: string; name: string }[] }) {
  const actions = useOrderActions()
  const toast = useToast()
  const [text, setText] = useState(order.discount_cents ? centsToInput(order.discount_cents) : '')
  const [actor, setActor] = useState<string | null>(null)
  const cents = parseMoney(text) ?? 0
  const needActor = employees.length > 0
  const save = () =>
    actions.discount.mutate(
      { id: order.id, version: order.version, cents, actor },
      { onSuccess: () => (onClose(), toast.success(cents ? `Desconto de ${money(cents)} aplicado.` : 'Desconto removido.')), onError: (e) => toast.error(e.message) },
    )
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Desconto"
      footer={
        <Button size="lg" block onClick={save} loading={actions.discount.isPending} disabled={cents > order.subtotal_cents || (needActor && !actor)}>
          Aplicar desconto
        </Button>
      }
    >
      <p className="text-muted">Valor dos serviços: {money(order.subtotal_cents)}</p>
      <div className="mt-3 flex items-center gap-2 rounded-2xl px-4 ring-1 ring-line focus-within:ring-2 focus-within:ring-brand-500">
        <span className="text-2xl font-bold text-slate-400">R$</span>
        <input inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="0,00" className="tabular h-16 w-full text-3xl font-extrabold" />
      </div>
      <div className="mt-3 flex gap-2">
        {[5, 10, 15, 20].map((p) => (
          <button key={p} onClick={() => setText(centsToInput(Math.round((order.subtotal_cents * p) / 100)))} className="h-12 flex-1 rounded-xl bg-slate-100 font-bold">
            {p}%
          </button>
        ))}
      </div>
      {cents > 0 && <p className="mt-4 text-lg">Novo total: <strong className="tabular">{money(Math.max(0, order.subtotal_cents - cents))}</strong></p>}
      {needActor && (
        <div className="mt-5">
          <p className="mb-2 text-sm font-semibold text-slate-700">Quem está dando o desconto?</p>
          <div className="flex flex-wrap gap-2">
            {employees.map((e) => (
              <button key={e.id} onClick={() => setActor(e.id)} className={clsx('h-12 rounded-xl px-4 font-semibold', actor === e.id ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}>
                {e.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  )
}

function CancelSheet({ order, staff, open, onClose }: { order: Order; staff: boolean; open: boolean; onClose: () => void }) {
  const actions = useOrderActions()
  const toast = useToast()
  const navigate = useNavigate()
  const [reason, setReason] = useState('')
  const done = (msg: string) => {
    onClose()
    toast.success(msg)
  }
  const submit = () =>
    staff
      ? actions.cancel.mutate({ id: order.id, reason }, { onSuccess: () => (done(`OS ${order.number} cancelada.`), navigate(-1)), onError: (e) => toast.error(e.message) })
      : actions.requestCancel.mutate({ id: order.id, reason }, { onSuccess: () => done('Pedido enviado. O dono vai aprovar pelo celular.'), onError: (e) => toast.error(e.message) })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={staff ? 'Cancelar OS' : 'Pedir cancelamento'}
      footer={
        <Button variant="danger" size="lg" block onClick={submit} disabled={reason.trim().length < 3} loading={actions.cancel.isPending || actions.requestCancel.isPending}>
          {staff ? 'Cancelar OS' : 'Enviar pedido ao dono'}
        </Button>
      }
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {['Entrada duplicada', 'Cliente desistiu', 'Erro no cadastro'].map((r) => (
          <button key={r} onClick={() => setReason(r)} className={clsx('h-11 rounded-xl px-4 font-semibold', reason === r ? 'bg-slate-900 text-white' : 'bg-slate-100')}>
            {r}
          </button>
        ))}
      </div>
      <TextArea label="Motivo" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Conte o que aconteceu" />
    </Sheet>
  )
}

/** O que a exclusão desfaz, em uma linha cada. */
function deleteEffects(order: Order): string[] {
  const p = order.payment
  const lines: string[] = []
  if (p?.method === 'package') lines.push('A lavagem volta para o pacote do cliente.')
  else if (p?.method === 'subscription') lines.push('A lavagem volta para a assinatura do cliente.')
  else if (p?.method === 'loyalty') lines.push('Os carimbos voltam para a cartela do cliente.')
  else if (p) lines.push(`${money(p.amount_cents)} em ${PAYMENT_LABELS[p.method] ?? p.method} saem do caixa.`)
  if (order.payment_status === 'receivable') lines.push(`${money(order.total_cents)} saem do A receber.`)
  if (order.discount_by?.includes('Indicação')) lines.push('O desconto de indicação volta para o cliente.')
  lines.push('A OS some das listas e dos números.')
  return lines
}

function DeleteSheet({ order, open, onClose, onDone }: { order: Order; open: boolean; onClose: () => void; onDone: () => void }) {
  const actions = useOrderActions()
  const toast = useToast()
  const submit = () =>
    actions.remove.mutate(
      { id: order.id, version: order.version },
      {
        onSuccess: () => (onClose(), toast.success(`OS ${order.number} excluída.`), onDone()),
        onError: (e) => toast.error(e.message),
      },
    )
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Excluir OS ${order.number}?`}
      footer={
        <Button variant="danger" size="lg" block onClick={submit} loading={actions.remove.isPending} icon={<Trash2 className="size-5" />}>
          Excluir OS
        </Button>
      }
    >
      <ul className="flex flex-col gap-2.5">
        {deleteEffects(order).map((line) => (
          <li key={line} className="flex items-start gap-2.5">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-red-500" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

/** Desconto ganho por indicação: um toque aplica na OS. */
function ReferralReward({ order }: { order: Order }) {
  const actions = useOrderActions()
  const toast = useToast()
  const benefits = useQuery({
    queryKey: ['order-benefits', order.id, order.version],
    queryFn: () => unwrap(api.GET('/api/orders/{order_id}/benefits', { params: { path: { order_id: order.id } } })),
  })
  const reward = benefits.data?.referral_rewards[0]
  if (!reward) return null
  return (
    <Button
      variant="ghost"
      className="mt-1"
      loading={actions.useReward.isPending}
      icon={<Gift className="size-4" />}
      onClick={() =>
        actions.useReward.mutate(
          { id: order.id, version: order.version, rewardId: reward.id },
          { onSuccess: () => toast.success('Desconto de indicação aplicado.'), onError: (e) => toast.error(e.message) },
        )
      }
    >
      Usar desconto de indicação ({money(reward.amount_cents)})
    </Button>
  )
}
