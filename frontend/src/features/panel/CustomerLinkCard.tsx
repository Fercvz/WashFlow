import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, MessageCircle, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { api, unwrap } from '@/api/client'
import { firstName } from '@/lib/format'
import { openWhatsApp } from '@/features/orders/api'
import { Button } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/primitives'
import { useToast } from '@/shared/ui/Toast'

/** Link pessoal do cliente: copiar, mandar no WhatsApp ou trocar por um novo. */
export function CustomerLinkCard({ customerId, name, whatsapp, bare }: { customerId: string; name: string; whatsapp: string; bare?: boolean }) {
  const toast = useToast()
  const qc = useQueryClient()
  const key = ['customer-link', customerId]
  const path = { params: { path: { customer_id: customerId } } }
  const link = useQuery({ queryKey: key, queryFn: () => unwrap(api.GET('/api/customers/{customer_id}/link', path)) })
  const renew = useMutation({
    mutationFn: () => unwrap(api.POST('/api/customers/{customer_id}/link/renew', path)),
    onSuccess: (data) => {
      qc.setQueryData(key, data)
      toast.success('Link novo gerado. O anterior parou de funcionar.')
    },
    onError: (e) => toast.error(e.message),
  })
  const url = link.data?.url
  const copy = () =>
    url &&
    navigator.clipboard
      .writeText(url)
      .then(() => toast.success('Link copiado.'))
      .catch(() => toast.error('Não foi possível copiar. Segure no link para copiar.'))
  const send = () => {
    if (!url) return
    const text = `Olá, ${firstName(name)}! Aqui você acompanha suas lavagens, as fotos da inspeção e atualiza seus dados: ${url}`
    openWhatsApp(`https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`)
  }
  return (
    <Wrap bare={bare}>
      <p className="text-muted">Histórico, fotos da inspeção e dados.</p>
      {/* Três linhas: o link com o copiar, gerar novo link e enviar no WhatsApp. */}
      <div className="mt-3 flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate rounded-xl bg-slate-50 px-3 py-2.5 font-mono text-sm text-slate-600 ring-1 ring-line">{url ?? '…'}</p>
        <button
          type="button"
          onClick={copy}
          disabled={!url}
          className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-slate-600 ring-1 ring-line active:bg-slate-50 disabled:opacity-50"
          aria-label="Copiar link"
          title="Copiar link"
        >
          <Copy className="size-5" />
        </button>
      </div>
      <Button variant="secondary" block className="mt-2" onClick={() => renew.mutate()} loading={renew.isPending} icon={<RefreshCw className="size-4" />}>
        Gerar novo link
      </Button>
      <Button block className="mt-2" onClick={send} disabled={!url} icon={<MessageCircle className="size-5" />}>
        Enviar no WhatsApp
      </Button>
    </Wrap>
  )
}

/** Dentro de uma folha (bare) não precisa de cartão em volta. */
function Wrap({ bare, children }: { bare?: boolean; children: ReactNode }) {
  return bare ? <div>{children}</div> : <Card className="p-4 sm:p-6">{children}</Card>
}
