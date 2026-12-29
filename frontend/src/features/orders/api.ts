import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, newKey, unwrap, type ItemIn, type Order, type PaymentMethod, type S } from '@/api/client'

export const keys = {
  catalog: ['catalog'] as const,
  employees: (all: boolean) => ['employees', all] as const,
  board: ['board'] as const,
  order: (id: string) => ['order', id] as const,
  dashboard: ['dashboard'] as const,
}

export const useCatalog = () =>
  // Sempre busca de novo ao abrir a tela: serviço ou preço que o dono acabou de mudar já aparece no tablet.
  useQuery({ queryKey: keys.catalog, queryFn: () => unwrap(api.GET('/api/catalog')), staleTime: 0 })

export const useEmployees = (all = false) =>
  useQuery({
    queryKey: keys.employees(all),
    queryFn: () => unwrap(api.GET('/api/employees', { params: { query: { active_only: !all } } })),
    staleTime: 60_000,
  })

export const useBoard = () =>
  useQuery({
    queryKey: keys.board,
    queryFn: () => unwrap(api.GET('/api/orders/board')),
    refetchInterval: 15_000,
  })

export const useOrder = (id: string) =>
  useQuery({
    queryKey: keys.order(id),
    queryFn: () => unwrap(api.GET('/api/orders/{order_id}', { params: { path: { order_id: id } } })),
    // O cliente pode aprovar um serviço extra pelo link a qualquer momento.
    refetchInterval: 15_000,
  })

export const useLookup = (plate: string) =>
  useQuery({
    queryKey: ['lookup', plate],
    queryFn: () => unwrap(api.GET('/api/vehicles/lookup', { params: { query: { plate } } })),
    enabled: plate.length >= 3,
    staleTime: 10_000,
  })

/** Toda ação sobre a OS atualiza a OS, a tela inicial e o painel. */
function useOrderMutation<V>(fn: (vars: V) => Promise<Order>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (order) => {
      qc.setQueryData(keys.order(order.id), order)
      qc.invalidateQueries({ queryKey: keys.board })
      qc.invalidateQueries({ queryKey: keys.dashboard })
      qc.invalidateQueries({ queryKey: ['orders'] })
    },
    onError: (_e, vars) => {
      // Conflito de versão: busca a OS atualizada.
      const id = (vars as { id?: string })?.id
      if (id) qc.invalidateQueries({ queryKey: keys.order(id) })
    },
  })
}

const path = (id: string) => ({ params: { path: { order_id: id } } })

export function useOrderActions() {
  const qc = useQueryClient()
  return {
    create: useOrderMutation((body: S['OrderCreate']) => unwrap(api.POST('/api/orders', { body }))),
    ready: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        // keepalive: o WhatsApp abre por cima na mesma hora, e o pedido precisa chegar ao servidor mesmo assim.
        unwrap(api.POST('/api/orders/{order_id}/ready', { ...path(id), body: { version }, keepalive: true })),
      onSuccess: (res) => {
        qc.setQueryData(keys.order(res.order.id), res.order)
        qc.invalidateQueries({ queryKey: keys.board })
      },
    }),
    start: useOrderMutation(({ id, version }: { id: string; version: number }) =>
      unwrap(api.POST('/api/orders/{order_id}/start', { ...path(id), body: { version } })),
    ),
    undoStart: useOrderMutation(({ id, version }: { id: string; version: number }) =>
      unwrap(api.POST('/api/orders/{order_id}/start/undo', { ...path(id), body: { version } })),
    ),
    undoReady: useOrderMutation(({ id, version }: { id: string; version: number }) =>
      unwrap(api.POST('/api/orders/{order_id}/ready/undo', { ...path(id), body: { version } })),
    ),
    pay: useOrderMutation(
      ({ id, version, method, actor, benefit }: { id: string; version: number; method: PaymentMethod | 'later'; actor?: string | null; benefit?: string | null }) =>
        unwrap(
          api.POST('/api/orders/{order_id}/pay', {
            ...path(id),
            body: { version, method, idempotency_key: newKey(), acting_employee_id: actor ?? null, benefit_id: benefit ?? null },
          }),
        ),
    ),
    undoPay: useOrderMutation(({ id, version }: { id: string; version: number }) =>
      unwrap(api.POST('/api/orders/{order_id}/pay/undo', { ...path(id), body: { version } })),
    ),
    settle: useOrderMutation(({ id, method }: { id: string; method: PaymentMethod }) =>
      unwrap(api.POST('/api/orders/{order_id}/settle', { ...path(id), body: { method, idempotency_key: newKey() } })),
    ),
    discount: useOrderMutation(
      ({ id, version, cents, actor }: { id: string; version: number; cents: number; actor?: string | null }) =>
        unwrap(
          api.PUT('/api/orders/{order_id}/discount', {
            ...path(id),
            body: { version, discount_cents: cents, acting_employee_id: actor ?? null },
          }),
        ),
    ),
    items: useOrderMutation(({ id, version, items }: { id: string; version: number; items: ItemIn[] }) =>
      unwrap(api.PUT('/api/orders/{order_id}/items', { ...path(id), body: { version, items } })),
    ),
    pickup: useOrderMutation(({ id, ...body }: { id: string; version: number; pickup_at: string | null }) =>
      unwrap(api.PUT('/api/orders/{order_id}/pickup', { ...path(id), body })),
    ),
    details: useOrderMutation(
      ({ id, ...body }: { id: string; version: number; notes: string | null; belongings: string | null; key_tag: string | null }) =>
        unwrap(api.PUT('/api/orders/{order_id}/details', { ...path(id), body })),
    ),
    cancel: useOrderMutation(({ id, reason }: { id: string; reason: string }) =>
      unwrap(api.POST('/api/orders/{order_id}/cancel', { ...path(id), body: { reason } })),
    ),
    remove: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        unwrap(api.POST('/api/orders/{order_id}/delete', { ...path(id), body: { version } })),
      onSuccess: (o) => {
        qc.setQueryData(keys.order(o.id), o)
        qc.invalidateQueries({ queryKey: keys.board })
        qc.invalidateQueries({ queryKey: keys.dashboard })
        qc.invalidateQueries({ queryKey: ['orders'] })
        qc.invalidateQueries({ queryKey: ['cancel-requests'] })
        qc.invalidateQueries({ queryKey: ['customers'] })
      },
    }),
    requestCancel: useMutation({
      mutationFn: ({ id, reason, actor }: { id: string; reason: string; actor?: string | null }) =>
        unwrap(api.POST('/api/orders/{order_id}/cancel-request', { ...path(id), body: { reason, acting_employee_id: actor ?? null } })),
      onSuccess: (_d, v) => {
        qc.invalidateQueries({ queryKey: keys.order(v.id) })
        qc.invalidateQueries({ queryKey: keys.board })
      },
    }),
    addDamage: useMutation({
      mutationFn: ({ id, ...body }: { id: string; x: number; y: number; description: string; acting_employee_id?: string | null }) =>
        unwrap(api.POST('/api/orders/{order_id}/damage-points', { ...path(id), body })),
      onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: keys.order(v.id) }),
    }),
    deleteDamage: useMutation({
      mutationFn: ({ pointId }: { pointId: string; orderId: string }) =>
        unwrap(api.DELETE('/api/damage-points/{point_id}', { params: { path: { point_id: pointId } } })),
      onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: keys.order(v.orderId) }),
    }),
    proposeExtra: useMutation({
      mutationFn: ({ id, ...body }: { id: string; service_id: string; note: string | null; media_id: string | null; acting_employee_id?: string | null }) =>
        unwrap(api.POST('/api/orders/{order_id}/extras', { ...path(id), body })),
      onSuccess: (res) => {
        qc.setQueryData(keys.order(res.order.id), res.order)
        qc.invalidateQueries({ queryKey: keys.board })
      },
    }),
    decideExtra: useOrderMutation(({ extraId, approve, actor }: { id: string; extraId: string; approve: boolean; actor?: string | null }) =>
      unwrap(
        api.POST('/api/extras/{extra_id}/decide', {
          params: { path: { extra_id: extraId } },
          body: { approve, acting_employee_id: actor ?? null },
        }),
      ),
    ),
    withdrawExtra: useOrderMutation(({ extraId, actor }: { id: string; extraId: string; actor?: string | null }) =>
      unwrap(api.POST('/api/extras/{extra_id}/withdraw', { params: { path: { extra_id: extraId } }, body: { acting_employee_id: actor ?? null } })),
    ),
    useReward: useOrderMutation(({ id, version, rewardId }: { id: string; version: number; rewardId: string }) =>
      unwrap(api.POST('/api/orders/{order_id}/referral-reward', { ...path(id), body: { version, reward_id: rewardId } })),
    ),
    deleteMedia: useMutation({
      mutationFn: ({ mediaId }: { mediaId: string; orderId: string }) =>
        unwrap(api.DELETE('/api/media/{media_id}', { params: { path: { media_id: mediaId } } })),
      onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: keys.order(v.orderId) }),
    }),
  }
}

/** Abre o WhatsApp do aparelho com a mensagem pronta. Sem telefone (cliente avulso), não abre nada.
 * Devolve se abriu: depois de esperar o servidor, o navegador pode bloquear (use `useWhatsApp`). */
export function openWhatsApp(url: string): boolean {
  if (!url) return false
  // Sem 'noopener' aqui: com ele o navegador nunca conta se bloqueou. O vínculo é cortado logo abaixo.
  const opened = window.open(url, '_blank')
  if (opened) opened.opener = null
  return !!opened
}

/** Mensagens prontas que abrem no WhatsApp. */
export const messages = {
  ready: (orderId: string) =>
    unwrap(api.GET('/api/orders/{order_id}/ready-message', { params: { path: { order_id: orderId } } })),
  thanks: (orderId: string) =>
    unwrap(api.GET('/api/orders/{order_id}/thanks-message', { params: { path: { order_id: orderId } } })),
  extra: (extraId: string) => unwrap(api.GET('/api/extras/{extra_id}/message', { params: { path: { extra_id: extraId } } })),
}
