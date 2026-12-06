import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Download, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api, unwrap } from '@/api/client'
import { dateBR } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Card, Field } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'

/** LGPD na ficha do cliente (só o dono): baixar os dados ou apagar a pedido do cliente. */
export function PrivacyCard({ customerId, name, erasedAt }: { customerId: string; name: string; erasedAt?: string | null }) {
  const [erasing, setErasing] = useState(false)
  const [typed, setTyped] = useState('')
  const toast = useToast()
  const qc = useQueryClient()
  const erase = useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/customers/{customer_id}/erase', { params: { path: { customer_id: customerId } }, body: { confirm_name: typed } })),
    onSuccess: () => {
      toast.success('Dados pessoais apagados. O histórico de pagamentos ficou, sem nome.')
      setErasing(false)
      qc.invalidateQueries({ queryKey: ['customer', customerId] })
      qc.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: (e) => toast.error(e.message),
  })
  if (erasedAt)
    return (
      <Card className="flex items-center gap-3 p-5 text-muted">
        <ShieldCheck className="size-6 text-slate-400" /> Dados pessoais apagados em {dateBR(erasedAt)} a pedido do cliente.
      </Card>
    )
  return (
    <Card className="flex flex-col gap-3 p-5">
      <p className="flex items-center gap-2 font-bold">
        <ShieldCheck className="size-5 text-slate-500" /> Dados do cliente (LGPD)
      </p>
      <p className="text-sm text-muted">Se o cliente pedir, entregue uma cópia dos dados dele ou apague o cadastro.</p>
      <div className="flex flex-wrap gap-2">
        <a href={`/api/customers/${customerId}/export`} download>
          <Button variant="secondary" icon={<Download className="size-5" />}>
            Baixar dados
          </Button>
        </a>
        <Button variant="ghost" className="text-red-700" icon={<Trash2 className="size-5" />} onClick={() => setErasing(true)}>
          Apagar dados
        </Button>
      </div>
      <Sheet
        open={erasing}
        onClose={() => setErasing(false)}
        title="Apagar dados do cliente"
        footer={
          <Button variant="danger" size="lg" block onClick={() => erase.mutate()} loading={erase.isPending} disabled={!typed.trim()}>
            Apagar para sempre
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <p>
            Nome, WhatsApp, e-mail, CPF, aniversário e placa saem do cadastro e não voltam. As lavagens e os pagamentos continuam nas contas, sem o nome do cliente.
          </p>
          <p className="text-sm text-muted">Baixe os dados antes, se o cliente quiser uma cópia.</p>
          <Field label={`Para confirmar, digite: ${name}`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </div>
      </Sheet>
    </Card>
  )
}
