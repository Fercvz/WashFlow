import { MessageCircle } from 'lucide-react'
import { Button } from '@/shared/ui/Button'

/** Antes de começar: deixa claro quantas mensagens a pessoa vai mandar, uma por uma. */
export function ConfirmSend({ count, loading, onConfirm, onBack }: { count: number; loading?: boolean; onConfirm: () => void; onBack: () => void }) {
  return (
    <div className="flex flex-col gap-3" role="alertdialog" aria-label="Confirmar envio">
      <div className="flex items-start gap-3 rounded-2xl bg-orange-50 p-4 ring-1 ring-orange-200">
        <MessageCircle className="mt-0.5 size-6 shrink-0 text-orange-600" />
        <p className="text-orange-950">
          <strong className="block text-lg">{count === 1 ? 'Você vai enviar 1 mensagem' : `Você vai enviar ${count} mensagens`}</strong>
          Uma por uma, pelo seu WhatsApp. Concorda?
        </p>
      </div>
      <div className="flex gap-2">
        <Button size="lg" variant="secondary" onClick={onBack}>
          Não
        </Button>
        <Button size="lg" variant="success" className="flex-1" loading={loading} onClick={onConfirm}>
          Concordo, começar
        </Button>
      </div>
    </div>
  )
}
