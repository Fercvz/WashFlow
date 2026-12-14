import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Download, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, unwrap } from '@/api/client'
import { Button } from '@/shared/ui/Button'
import { Card, Field } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'

/** Na ficha do cliente (só o dono): baixar os dados ou excluir o cliente. */
export function PrivacyCard({ customerId, name }: { customerId: string; name: string }) {
  const [erasing, setErasing] = useState(false)
  const [typed, setTyped] = useState('')
  const toast = useToast()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const erase = useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/customers/{customer_id}/erase', { params: { path: { customer_id: customerId } }, body: { confirm_name: typed } })),
    onSuccess: () => {
      toast.success(`${name} foi excluído. Os valores ficaram em "Cliente excluído".`)
      setErasing(false)
      qc.removeQueries({ queryKey: ['customer', customerId] })
      qc.invalidateQueries({ queryKey: ['customers'] })
      navigate('/painel/clientes')
    },
    onError: (e) => toast.error(e.message),
  })
  return (
    <Card className="flex flex-col gap-3 p-4 sm:p-5">
      <p className="text-sm text-muted">Baixe uma cópia dos dados para o cliente ou exclua o cadastro dele.</p>
      <div className="flex flex-wrap gap-2">
        <a href={`/api/customers/${customerId}/export`} download>
          <Button variant="secondary" icon={<Download className="size-5" />}>
            Baixar dados
          </Button>
        </a>
        <Button variant="danger" icon={<Trash2 className="size-5" />} onClick={() => setErasing(true)}>
          Excluir cliente
        </Button>
      </div>
      <Sheet
        open={erasing}
        onClose={() => setErasing(false)}
        title="Excluir cliente"
        footer={
          <Button variant="danger" size="lg" block onClick={() => erase.mutate()} loading={erase.isPending} disabled={!typed.trim()}>
            Excluir para sempre
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <p>
            O cadastro, os carros, o histórico e o link pessoal de <strong>{name}</strong> somem e não voltam.
          </p>
          <p className="text-sm text-muted">
            Os valores das lavagens, mensalidades e pacotes continuam no faturamento e nos números, sem nome, em "Cliente excluído".
          </p>
          <Field label={`Para confirmar, digite: ${name}`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </div>
      </Sheet>
    </Card>
  )
}
