import { useQueries } from '@tanstack/react-query'
import { messages } from './api'

/** Links do WhatsApp com a mensagem de "carro pronto", carregados antes do toque: assim o Pronto abre
 * o WhatsApp na hora, sem esperar o servidor (o iPhone bloqueia o que abre depois da espera).
 * A versão da OS entra na chave: mudou serviço ou valor, a mensagem é buscada de novo.
 * Cliente sem telefone (lavagem única) vem com o link vazio e não abre nada. */
export function useReadyLinks(orders: { id: string; version: number }[]) {
  const results = useQueries({
    queries: orders.map((o) => ({
      queryKey: ['ready-message', o.id, o.version],
      queryFn: () => messages.ready(o.id),
      staleTime: 60_000,
      // Falhou? O Pronto continua funcionando, com o botão do aviso como reserva.
      retry: 2,
    })),
  })
  return new Map(orders.map((o, i) => [o.id, results[i]?.data?.whatsapp_url]))
}
