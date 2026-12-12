import { useState } from 'react'
import type { OrderCard, PaymentMethod } from '@/api/client'
import { useToast } from '@/shared/ui/Toast'
import { messages, openWhatsApp, useOrderActions } from './api'

type Target = Pick<OrderCard, 'id' | 'number' | 'plate' | 'total_cents' | 'version'>

/** Pronto e pago com um toque, sem "Tem certeza?". Pronto tem "Desfazer" no aviso; o pagamento se corrige na OS pelo painel. */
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
      await actions.pay.mutateAsync({ id: o.id, version: o.version, method, benefit })
      setPaying(null)
      // Sem aviso depois do pagamento (pedido do Fernando): o cartão já muda para Pago/A receber.
      // Para corrigir, o painel tem "Corrigir pagamento" na OS.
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
