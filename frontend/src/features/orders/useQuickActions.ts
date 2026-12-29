import { useState } from 'react'
import type { OrderCard, PaymentMethod } from '@/api/client'
import { useToast } from '@/shared/ui/Toast'
import { messages, openWhatsApp, useOrderActions } from './api'
import { useWhatsApp, whatsAppAction } from './useWhatsApp'

type Target = Pick<OrderCard, 'id' | 'number' | 'plate' | 'total_cents' | 'version'>

/** Pronto e pago com um toque, sem "Tem certeza?". Pronto tem "Desfazer" no aviso; o pagamento se corrige na OS pelo painel. */
export function useQuickActions() {
  const actions = useOrderActions()
  const toast = useToast()
  const sendWhatsApp = useWhatsApp()
  const [paying, setPaying] = useState<Target | null>(null)

  // Iniciar: o carro sai da fila e vai para em andamento, com "Desfazer" no aviso.
  const start = async (o: Target) => {
    try {
      const res = await actions.start.mutateAsync({ id: o.id, version: o.version })
      toast.success(
        `OS ${o.number} em andamento.`,
        () => actions.undoStart.mutate({ id: o.id, version: res.version }, { onError: (e) => toast.error(e.message) }),
        undefined,
        `order:${o.id}`,
      )
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  /** `link`: mensagem já carregada (`useReadyLinks`). Com ela o WhatsApp abre no próprio toque. */
  const markReady = async (o: Target, link?: string) => {
    try {
      const saving = actions.ready.mutateAsync({ id: o.id, version: o.version })
      // Antes de qualquer espera: depois dela, o iPhone (e a internet lenta) bloqueia sem avisar.
      if (link) openWhatsApp(link)
      const res = await saving
      // A mensagem ainda não tinha carregado: tenta agora. Se bloquear, fica o botão do aviso.
      if (link === undefined) openWhatsApp(res.whatsapp_url)
      toast.success(
        `OS ${o.number} pronta.`,
        () =>
          actions.undoReady.mutate(
            { id: o.id, version: res.order.version },
            { onError: (e) => toast.error(e.message) },
          ),
        res.whatsapp_url ? whatsAppAction(res.whatsapp_url, 'Avisar no WhatsApp') : undefined,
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

  const thank = (orderId: string) =>
    messages
      .thanks(orderId)
      .then((m) => sendWhatsApp(m.whatsapp_url))
      .catch((e: Error) => toast.error(e.message))

  return {
    thank,
    start,
    startBusy: actions.start.isPending,
    markReady,
    readyBusy: actions.ready.isPending,
    paying,
    openPay: setPaying,
    closePay: () => setPaying(null),
    pay,
    payBusy: actions.pay.isPending,
  }
}
