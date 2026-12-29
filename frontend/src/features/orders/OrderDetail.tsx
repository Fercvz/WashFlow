import clsx from 'clsx'
import {
  Gift,
  ArrowLeft,
  Ban,
  Banknote,
  Camera,
  CalendarDays,
  Check,
  ClipboardList,
  Clock,
  FileDown,
  ShieldAlert,
  Play,
  Sparkles,
  type LucideIcon,
  HandCoins,
  Heart,
  KeyRound,
  MessageCircle,
  Package,
  Percent,
  Pencil,
  Phone,
  Trash2,
  TriangleAlert,
  Undo2,
  User,
  UserCheck,
  Video,
  Wallet,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, unwrap, type Order } from '@/api/client'
import { isOwner, isStaff, useMe } from '@/features/auth/useMe'
import { StepServices } from '@/features/tablet/entry/StepServices'
import { othersOf, serviceItems, servicesReady, toggleService } from '@/features/tablet/entry/draft'
import { centsToInput, dayBR, money, PAYMENT_LABELS, parseMoney, phoneBR } from '@/lib/format'
import { BottomBar } from '@/shared/ui/BottomBar'
import { Button } from '@/shared/ui/Button'
import { Card, PageLoader, PlateBadge, TextArea } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { STATUS_STYLE, StatusPill, type StatusKind } from '@/shared/ui/StatusPill'
import { useToast } from '@/shared/ui/Toast'
import { useCatalog, useEmployees, useOrder, useOrderActions, messages } from './api'
import { useReadyLinks } from './useReadyLinks'
import { useWhatsApp } from './useWhatsApp'
import { CLUB_ICONS } from '@/features/recurring/ClubIcons'
import { CarTopView } from './CarTopView'
import { ExtrasList, SuggestExtra } from './extras'
import { CaptureButton, DamageSheet } from './inspection'
import { pickupLabel } from './pickup'
import { PickupSheet } from './PickupPicker'
import { Section } from './Section'
import { PaymentSheet } from './PaymentSheet'
import { TimesCard } from './TimesCard'
import { stepBack } from './stepBack'
import { useUploads } from './uploads'
import { useQuickActions } from './useQuickActions'

/** Situação da OS: aguardando → em andamento → pronta → finalizada (ou pagamento pendente / cancelada). */
export function orderStatusKind(order: Pick<Order, 'status' | 'payment_status'> & { deleted_at?: string | null }): [StatusKind, string] {
  if (order.deleted_at) return ['cancelled', 'Excluída']
  if (order.status === 'cancelled') return ['cancelled', 'Cancelada']
  if (order.status === 'queued') return ['waiting', 'Na fila']
  if (order.status === 'in_progress') return ['progress', 'Em andamento']
  if (order.status === 'ready') return ['ready', 'Pronta']
  if (order.payment_status === 'receivable') return ['receivable', 'Pagamento pendente']
  return ['done', 'Finalizada']
}

export function StatusBadge({ order, size }: { order: Pick<Order, 'status' | 'payment_status'> & { deleted_at?: string | null }; size?: 'md' | 'lg' }) {
  const [kind, label] = orderStatusKind(order)
  return (
    <StatusPill kind={kind} size={size}>
      {label}
    </StatusPill>
  )
}

/** Como a OS foi (ou vai ser) paga: ícone, texto e cor. Clube com as cores do clube. */
function paymentLook(o: Order): { icon: LucideIcon; label: string; color: string } {
  const m = o.payment?.method
  if (m === 'subscription') return { icon: CLUB_ICONS.subscription, label: 'Assinatura', color: 'text-violet-700' }
  if (m === 'package') return { icon: CLUB_ICONS.package, label: 'Pacote', color: 'text-cyan-800' }
  if (m === 'loyalty') return { icon: CLUB_ICONS.loyalty, label: 'Fidelidade', color: 'text-rose-700' }
  if (m) return { icon: Banknote, label: PAYMENT_LABELS[m] ?? m, color: 'text-ink' }
  if (o.payment_status === 'receivable') return { icon: Wallet, label: 'Pendente', color: 'text-receivable' }
  if (o.status === 'cancelled') return { icon: Ban, label: '—', color: 'text-slate-400' }
  return { icon: Clock, label: 'Na retirada', color: 'text-slate-500' }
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

/** Ação em texto azul, com área de toque de 56 px. */
const LINK = 'flex min-h-14 shrink-0 items-center gap-1.5 rounded-xl px-2 font-bold text-brand-700 active:bg-brand-50'
/** Botões lado a lado dentro dos blocos; se não couber, o segundo desce. */
const ACTION = 'flex h-14 flex-auto items-center justify-center gap-1.5 rounded-2xl px-1.5 text-[13px] font-semibold whitespace-nowrap ring-1 transition active:scale-[0.98] min-[380px]:text-sm sm:text-base'
const CAPTURE = 'h-14 flex-1 gap-1.5 px-1.5 text-[13px] min-[380px]:text-sm sm:text-base'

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
  const readyLink = useReadyLinks(order.data && (order.data.status === 'in_progress' || order.data.status === 'ready') ? [order.data] : []).get(id)
  const toast = useToast()
  const sendWhatsApp = useWhatsApp()
  const [sheet, setSheet] = useState<null | 'services' | 'discount' | 'cancel' | 'settle' | 'delete'>(null)
  const [pickupOpen, setPickupOpen] = useState(false)
  const [damageAt, setDamageAt] = useState<{ x: number; y: number } | null>(null)

  if (order.isLoading || !order.data) return <PageLoader />
  const o = order.data
  const open = o.status === 'queued' || o.status === 'in_progress' || o.status === 'ready'
  const pendingUploads = uploads.tasks.filter((t) => t.orderId === o.id && t.status !== 'done')
  const fail = (e: Error) => toast.error(e.message)

  const pay = paymentLook(o)
  const date = new Date(o.created_at)
  const when = `${dayBR(o.created_at)} · ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  const hasMedia = o.media.length + pendingUploads.length > 0

  const [kind, label] = orderStatusKind(o)
  const { className: statusTone, icon: StatusIcon } = STATUS_STYLE[kind]
  // O mesmo nome da etapa no pátio.
  const statusLabel = kind === 'progress' ? 'Lavando' : label

  // Próxima ação no rodapé, na largura toda: fácil de alcançar com o polegar.
  const footer =
    o.status === 'queued' ? (
      <Button size="lg" loading={quick.startBusy} onClick={() => quick.start(o)} icon={<Play className="size-6" />}>
        Iniciar lavagem
      </Button>
    ) : o.status === 'in_progress' ? (
      <Button size="lg" variant="ready" loading={quick.readyBusy} onClick={() => quick.markReady(o, readyLink)} icon={<Sparkles className="size-6" />}>
        Pronto
      </Button>
    ) : o.status === 'ready' ? (
      <>
        {o.customer_whatsapp && (
          <Button
            size="lg"
            variant="secondary"
            className="!gap-2 !text-[15px]"
            onClick={() => (readyLink ? sendWhatsApp(readyLink) : messages.ready(o.id).then((res) => sendWhatsApp(res.whatsapp_url)).catch(fail))}
            icon={<MessageCircle className="size-5 shrink-0 text-emerald-600" />}
          >
            Reenviar aviso
          </Button>
        )}
        <Button size="lg" className="!gap-2 !text-[15px] sm:!text-lg" onClick={() => quick.openPay(o)} icon={<HandCoins className="size-6 shrink-0" />}>
          Pago e retirado
        </Button>
      </>
    ) : staff && o.status === 'delivered' && o.payment_status === 'receivable' && !o.deleted_at ? (
      <Button size="lg" variant="warning" onClick={() => setSheet('settle')} icon={<Wallet className="size-6" />}>
        Receber pagamento
      </Button>
    ) : null

  return (
    <div className={clsx('mx-auto max-w-6xl px-4 py-4 sm:px-5 sm:py-6 lg:px-8', footer && 'pb-28 sm:pb-28')}>
      {footer && <BottomBar>{footer}</BottomBar>}
      {pickupOpen && <PickupSheet order={o} onClose={() => setPickupOpen(false)} />}
      <div className="mb-4 flex items-center gap-2">
        <button onClick={() => navigate(backTo)} aria-label="Voltar" className="-ml-2 grid size-12 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100">
          <ArrowLeft className="size-6" />
        </button>
        <h1 className="tabular flex-1 text-2xl font-extrabold whitespace-nowrap sm:text-3xl">OS #{String(o.number).padStart(3, '0')}</h1>
        <p className="tabular flex items-center gap-2 text-sm whitespace-nowrap text-slate-600 min-[380px]:text-[15px]">
          <CalendarDays className="hidden size-5 shrink-0 min-[380px]:block text-slate-500" /> {when}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr] lg:gap-6 [&>*]:min-w-0">
        <div className="flex flex-col gap-4">
          <Card className="overflow-hidden">
            <div className={clsx('flex min-h-14 items-center justify-between gap-2 pr-1 pl-4', statusTone)}>
              <p className="flex items-center gap-2 text-[17px] font-bold">
                <StatusIcon className="size-5 shrink-0" /> {statusLabel}
              </p>
              <StepBack order={o} staff={staff} />
            </div>
            <div className="divide-y divide-line px-4">
              <div className="flex items-center gap-4 py-4">
                <PlateBadge plate={o.plate} size="card" />
                <div className="min-w-0 flex-1">
                  <p className="text-lg leading-snug font-bold break-words">{o.vehicle_model}</p>
                  {o.vehicle_color && <p className="text-muted">{o.vehicle_color}</p>}
                </div>
              </div>
              <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-3">
                <p className="flex min-w-0 items-center gap-2.5 py-2 font-bold">
                  <User className="size-5 shrink-0 text-slate-500" />
                  <span className="min-w-0 break-words">{o.customer_name}</span>
                </p>
                {o.customer_whatsapp && (
                  <a href={`tel:+${o.customer_whatsapp}`} className="tabular flex min-h-14 items-center gap-2 whitespace-nowrap text-brand-700">
                    <Phone className="size-5 shrink-0" /> {phoneBR(o.customer_whatsapp)}
                  </a>
                )}
              </div>
              <div className="flex items-stretch gap-3 py-2">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <UserCheck className="size-5 shrink-0 text-slate-500" />
                  <p className="min-w-0">
                    <span className="block text-sm text-muted">Atendido por</span>
                    <span className="block font-bold break-words">{o.employee_name}</span>
                  </p>
                </div>
                {(open || o.pickup_at) && (
                  <div className="flex min-h-14 items-center gap-2.5 border-l border-line pl-3">
                    <Clock className="size-5 shrink-0 text-slate-500" />
                    <p>
                      <span className="block text-sm text-muted">Retirada</span>
                      <span className="tabular block font-bold">{o.pickup_at ? pickupLabel(o.pickup_at) : 'Sem hora'}</span>
                    </p>
                    {open && (
                      <button type="button" onClick={() => setPickupOpen(true)} className={clsx(LINK, '-mr-2')}>
                        <Pencil className="size-4" /> {o.pickup_at ? 'Mudar' : 'Informar'}
                      </button>
                    )}
                  </div>
                )}
              </div>
              {o.status === 'delivered' && o.customer_whatsapp && (
                <div className="py-3">
                  <Button size="lg" variant="secondary" block onClick={() => quick.thank(o.id)} icon={<Heart className="size-5 text-rose-500" />}>
                    Agradecer no WhatsApp
                  </Button>
                </div>
              )}
              {o.cancel_pending && (
                <p className="flex items-center gap-2 py-3 font-semibold text-orange-800">
                  <TriangleAlert className="size-5 shrink-0" /> Cancelamento pedido, aguardando o dono
                </p>
              )}
              {o.status === 'cancelled' && !o.deleted_at && <p className="py-3 font-medium text-red-700">Cancelada: {o.cancel_reason}</p>}
              {o.deleted_at && <p className="py-3 font-medium text-red-700">Excluída em {dayBR(o.deleted_at)}</p>}
            </div>
          </Card>

          <Section
            id="os.servicos"
            icon={ClipboardList}
            title="Serviços"
            summary={<span className="tabular font-bold">{money(o.total_cents)}</span>}
            action={
              open && (
                <button type="button" onClick={() => setSheet('services')} className={LINK}>
                  <Pencil className="size-4" /> Editar
                </button>
              )
            }
          >
            <ul>
              {o.items.map((i) => (
                <li key={i.id} className="flex items-start justify-between gap-3 py-1.5">
                  <span className="flex min-w-0 items-start gap-2 text-slate-700">
                    {i.kind === 'product' && <Package className="mt-1 size-4 shrink-0 text-slate-400" />}
                    {i.quantity > 1 && <span className="text-muted">{i.quantity}×</span>} <span className="min-w-0 break-words">{i.description}</span>
                  </span>
                  <span className="tabular font-bold whitespace-nowrap">{money(i.total_cents)}</span>
                </li>
              ))}
              {o.discount_cents > 0 && (
                <li className="flex justify-between gap-3 py-1.5 text-orange-700">
                  <span>Desconto (por {o.discount_by})</span>
                  <span className="tabular font-bold whitespace-nowrap">− {money(o.discount_cents)}</span>
                </li>
              )}
            </ul>
            <ExtrasList order={o} />
            {open && (
              <div className="mt-2 flex flex-wrap gap-2">
                <SuggestExtra order={o} className={clsx(ACTION, 'bg-brand-50 text-brand-700 ring-brand-100')} />
                <button type="button" onClick={() => setSheet('discount')} className={clsx(ACTION, 'bg-white text-slate-700 ring-line')}>
                  <Percent className="size-4 shrink-0" /> {o.discount_cents ? 'Mudar desconto' : 'Dar desconto'}
                </button>
              </div>
            )}
            {open && <ReferralReward order={o} />}
            <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
              <p className="flex items-center justify-between gap-3">
                <span className="font-semibold text-slate-700">Valor total</span>
                <span className="tabular text-2xl font-extrabold">{money(o.total_cents)}</span>
              </p>
              {(o.payment || o.status === 'delivered') && (
                <p className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-slate-700">Pagamento</span>
                  <span className={clsx('flex items-center gap-2 font-bold', pay.color)}>
                    <pay.icon className="size-5 shrink-0" /> {pay.label}
                  </span>
                </p>
              )}
            </div>
          </Section>

          <Section id="os.fotos" icon={Camera} title="Fotos e vídeos">
            <div className="flex flex-col gap-3">
              <div className="flex gap-2">
                {open && (
                  <>
                    <CaptureButton
                      compact
                      label="Foto"
                      icon={<Camera className="size-5 shrink-0" />}
                      className={CAPTURE}
                      onCaptured={(c) => uploads.enqueue(o.id, [{ blob: c.blob, fileName: c.fileName, angle: 'Outra', actor: null, preview: c.preview }])}
                    />
                    <CaptureButton
                      compact
                      video
                      label="Vídeo"
                      icon={<Video className="size-5 shrink-0" />}
                      className={CAPTURE}
                      onCaptured={(c) => uploads.enqueue(o.id, [{ blob: c.blob, fileName: c.fileName, angle: 'Vídeo', actor: null, preview: c.preview }])}
                    />
                  </>
                )}
                <button
                  type="button"
                  onClick={() => sharePdf(o).catch(() => toast.error('Não foi possível gerar o relatório.'))}
                  className={clsx(ACTION, 'bg-brand-50 text-brand-700 ring-brand-100')}
                >
                  <FileDown className="size-5 shrink-0" /> Relatório PDF
                </button>
              </div>
              {hasMedia && (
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
            </div>
          </Section>
        </div>

        <div className="flex flex-col gap-4">
          <Section id="os.danos" icon={ShieldAlert} tone="bg-orange-50 text-orange-600" title="Danos do veículo">
            {open && <p className="mb-3 text-[15px] text-muted">Toque no carro para marcar o local do dano.</p>}
            <div className="rounded-2xl bg-surface p-2 ring-1 ring-line">
              <CarTopView marks={o.damage_points} onTap={open ? (x, y) => setDamageAt({ x, y }) : undefined} />
            </div>
            {o.damage_points.length === 0 ? (
              <p className="mt-4 flex items-center gap-2.5 font-semibold text-green-700">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-green-100">
                  <Check className="size-4" />
                </span>
                Nenhum dano registrado
              </p>
            ) : (
              <ol className="mt-2 divide-y divide-line">
                {o.damage_points.map((d, i) => (
                  <li key={d.id} className="flex min-h-14 items-center gap-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-red-600 text-sm font-bold text-white">{i + 1}</span>
                    <span className="min-w-0 flex-1 py-2 break-words">{d.description}</span>
                    {open && (
                      <button type="button" onClick={() => actions.deleteDamage.mutate({ pointId: d.id, orderId: o.id }, { onError: fail })} className="h-14 px-2 font-semibold text-red-600">
                        Remover
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <TimesCard order={o} />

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
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              {!o.cancel_pending && (
                <Button size="lg" variant="danger" onClick={() => setSheet('cancel')} icon={<Ban className="size-5" />}>
                  {staff ? 'Cancelar OS' : 'Pedir cancelamento'}
                </Button>
              )}
            </div>
          )}
          {owner && !o.deleted_at && (
            <Button size="lg" variant="danger" block onClick={() => setSheet('delete')} icon={<Trash2 className="size-5" />}>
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

/** Voltar uma etapa, para quem tocou no botão errado: um toque, sem "Tem certeza?". */
function StepBack({ order: o, staff }: { order: Order; staff: boolean }) {
  const actions = useOrderActions()
  const toast = useToast()
  const [now, setNow] = useState(() => Date.now())
  const step = stepBack(o, staff, now)
  // O tablet só volta uma OS finalizada por 2 minutos: quando o tempo acaba, o botão some.
  const timed = step?.action === 'undoPay'
  useEffect(() => {
    if (!timed) return
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [timed])
  const back = (action: 'undoPay' | 'undoStart' | 'undoReady', done: string) =>
    actions[action].mutate({ id: o.id, version: o.version }, { onSuccess: () => toast.success(done, undefined, undefined, `order:${o.id}`), onError: (e) => toast.error(e.message) })
  const cls = 'flex min-h-14 items-center gap-2 rounded-xl px-3 text-[15px] font-semibold whitespace-nowrap text-slate-700 disabled:opacity-45'
  if (staff && o.status === 'delivered' && o.payment_status !== 'receivable' && !o.deleted_at)
    return (
      <button type="button" disabled={actions.undoPay.isPending} className={cls} onClick={() => back('undoPay', 'Pagamento desfeito. A OS voltou para Pronta.')}>
        <Undo2 className="size-5 shrink-0" /> Corrigir pagamento
      </button>
    )
  if (!step) return null
  return (
    <button type="button" disabled={actions[step.action].isPending} className={cls} onClick={() => back(step.action, `OS ${o.number} voltou para ${step.to}.`)}>
      <Undo2 className="size-5 shrink-0" /> Voltar para {step.to}
    </button>
  )
}

function ServicesSheet({ order, open, onClose }: { order: Order; open: boolean; onClose: () => void }) {
  const catalog = useCatalog()
  const actions = useOrderActions()
  const toast = useToast()
  const [services, setServices] = useState(() => order.items.flatMap((i) => (i.kind === 'service' && i.service_id ? [i.service_id] : [])))
  const [others, setOthers] = useState(() => othersOf(order.items))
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
          ...serviceItems(services, others),
          ...Object.entries(products).filter(([, q]) => q > 0).map(([id, q]) => ({ kind: 'product' as const, product_id: id, quantity: q })),
        ],
      },
      { onSuccess: () => (onClose(), toast.success('Serviços atualizados.')), onError: (e) => toast.error(e.message) },
    )
  return (
    <Sheet open={open} onClose={onClose} title="Alterar serviços" wide footer={<Button icon={<Check className="size-5" />} size="lg" block onClick={save} loading={actions.items.isPending} disabled={!servicesReady(services, others, catalog.data.services)}>Salvar</Button>}>
      <StepServices
        catalog={catalog.data}
        vehicleTypeId={order.vehicle_type_id}
        card={null}
        selected={services}
        others={others}
        onOthers={setOthers}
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
        <Button icon={<Check className="size-5" />} size="lg" block onClick={save} loading={actions.discount.isPending} disabled={cents > order.subtotal_cents || (needActor && !actor)}>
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
