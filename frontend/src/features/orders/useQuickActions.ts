import { createElement, useState } from 'react'
import { Heart } from 'lucide-react'
import type { OrderCard, PaymentMethod } from '@/api/client'
import { PAYMENT_LABELS } from '@/lib/format'
import { useToast } from '@/shared/ui/Toast'
import { messages, openWhatsApp, useOrderActions } from './api'

type Target = Pick<OrderCard, 'id' | 'number' | 'plate' | 'total_cents' | 'version'>

/** Pronto e pago com um toque, e "Desfazer" no aviso em vez de "Tem certeza?". */
export function useQuickActions() {
  const actions = useOrderActions()
  const toast = useToast()
  const [paying, setPaying] = useState<Target | null>(null)

  const markReady = async (o: Target) => {
    try {
      const res = await actions.ready.mutateAsync({ id: o.id, version: o.version })
      openWhatsApp(res.whatsapp_url)
      toast.success(`OS ${o.number} pronta. Toque em enviar no WhatsApp.`, () =>
        actions.undoReady.mutate(
          { id: o.id, version: res.order.version },
          { onError: (e) => toast.error(e.message) },
        ),
        undefined,
        `order:${o.id}`,
      )
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const pay = async (method: PaymentMethod | 'later', benefit?: string | null) => {
    if (!paying) return
    const o = paying
    try {
      const order = await actions.pay.mutateAsync({ id: o.id, version: o.version, method, benefit })
      setPaying(null)
      const label = method === 'later' ? 'ficou em A receber' : `paga no ${PAYMENT_LABELS[method]}`
      toast.success(
        `OS ${o.number} ${label}.`,
        () => actions.undoPay.mutate({ id: o.id, version: order.version }, { onError: (e) => toast.error(e.message) }),
        { label: 'Agradecer', icon: createElement(Heart, { className: 'size-5' }), onClick: () => thank(o.id) },
        `order:${o.id}`,
      )
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  /** Arrastou de Prontos de volta para Em andamento. */
  const backToProgress = (o: Target) =>
    actions.undoReady.mutate(
      { id: o.id, version: o.version },
      {
        onSuccess: () => toast.success(`OS ${o.number} voltou para Em andamento.`, undefined, undefined, `order:${o.id}`),
        onError: (e) => toast.error(e.message),
      },
    )

  const thank = (orderId: string) =>
    messages
      .thanks(orderId)
      .then((m) => openWhatsApp(m.whatsapp_url))
      .catch((e: Error) => toast.error(e.message))

  return {
    thank,
    markReady,
    backToProgress,
    readyBusy: actions.ready.isPending,
    paying,
    openPay: setPaying,
    closePay: () => setPaying(null),
    pay,
    payBusy: actions.pay.isPending,
  }
}
