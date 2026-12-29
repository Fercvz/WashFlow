import { MessageCircle } from 'lucide-react'
import { createElement } from 'react'
import { useToast } from '@/shared/ui/Toast'
import { openWhatsApp } from './api'

/** Botão grande do aviso: abre o WhatsApp direto no toque, que nenhum navegador bloqueia. */
export const whatsAppAction = (url: string, label = 'Abrir WhatsApp') => ({
  label,
  icon: createElement(MessageCircle, { className: 'size-6' }),
  onClick: () => void openWhatsApp(url),
})

/** Para abrir o WhatsApp depois de esperar o servidor. O iPhone (e qualquer navegador com internet
 * lenta) bloqueia essa abertura: nesse caso o aviso traz o botão para abrir no toque. */
export function useWhatsApp() {
  const toast = useToast()
  return (url: string, text?: string) => {
    if (url && !openWhatsApp(url)) toast.success(text ?? 'Mensagem pronta.', undefined, whatsAppAction(url))
    else if (text) toast.success(text)
  }
}
