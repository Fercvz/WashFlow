import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, newKey, unwrap, type S } from '@/api/client'

export type Plan = S['SubscriptionPlanOut']
export type Subscription = S['SubscriptionOut']
export type PackagePlan = S['PackagePlanOut']
export type Promotion = S['PromotionOut']
export type Benefits = S['BenefitsOut']
export type Overdue = S['OverdueOut']
export type MoneyMethod = 'pix' | 'debit' | 'credit' | 'cash'

export const MONEY_METHODS: { method: MoneyMethod; label: string }[] = [
  { method: 'pix', label: 'Pix' },
  { method: 'debit', label: 'Débito' },
  { method: 'credit', label: 'Crédito' },
  { method: 'cash', label: 'Dinheiro' },
]

export const rkeys = {
  plans: ['recurring', 'plans'] as const,
  subscriptions: ['recurring', 'subscriptions'] as const,
  overdue: ['recurring', 'overdue'] as const,
  packagePlans: ['recurring', 'package-plans'] as const,
  loyalty: ['recurring', 'loyalty'] as const,
  promotions: ['recurring', 'promotions'] as const,
  holders: ['recurring', 'holders'] as const,
  members: ['recurring', 'members'] as const,
  benefits: (customerId: string) => ['recurring', 'benefits', customerId] as const,
}

export const usePlans = () => useQuery({ queryKey: rkeys.plans, queryFn: () => unwrap(api.GET('/api/subscription-plans')) })
export const useSubscriptions = () => useQuery({ queryKey: rkeys.subscriptions, queryFn: () => unwrap(api.GET('/api/subscriptions')) })
/** Mensalidades vencidas: gestão, só o dono busca. */
export const useOverdue = (enabled = true) =>
  useQuery({ queryKey: rkeys.overdue, enabled, queryFn: () => unwrap(api.GET('/api/subscription-charges/overdue')) })
export const usePackagePlans = () => useQuery({ queryKey: rkeys.packagePlans, queryFn: () => unwrap(api.GET('/api/package-plans')) })
export const useLoyalty = () => useQuery({ queryKey: rkeys.loyalty, queryFn: () => unwrap(api.GET('/api/loyalty/settings')) })
export const usePromotions = () => useQuery({ queryKey: rkeys.promotions, queryFn: () => unwrap(api.GET('/api/promotions')) })
export const usePackageHolders = () => useQuery({ queryKey: rkeys.holders, queryFn: () => unwrap(api.GET('/api/customer-packages')) })
export const useLoyaltyMembers = () => useQuery({ queryKey: rkeys.members, queryFn: () => unwrap(api.GET('/api/loyalty/members')) })
export const useBenefits = (customerId: string) =>
  useQuery({
    queryKey: rkeys.benefits(customerId),
    queryFn: () => unwrap(api.GET('/api/customers/{customer_id}/benefits', { params: { path: { customer_id: customerId } } })),
  })

/** Na entrada do carro: assinatura deste carro, pacotes e cartela do cliente. */
export const useEntryBenefits = (customerId: string | undefined, vehicleId: string | undefined) =>
  useQuery({
    queryKey: [...rkeys.benefits(customerId ?? ''), vehicleId],
    enabled: !!customerId && !!vehicleId,
    queryFn: () =>
      unwrap(
        api.GET('/api/customers/{customer_id}/benefits', {
          params: { path: { customer_id: customerId ?? '' }, query: { vehicle_id: vehicleId } },
        }),
      ),
  })

/** Toda mudança na receita recorrente atualiza as listas e o painel. */
export function useRecurringActions() {
  const qc = useQueryClient()
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['recurring'] })
    qc.invalidateQueries({ queryKey: ['dashboard'] })
    qc.invalidateQueries({ queryKey: ['customers'] })
  }
  const useAction = <V, R>(fn: (v: V) => Promise<R>) => useMutation({ mutationFn: fn, onSuccess: refresh })
  return {
    savePlan: useAction(({ id, body }: { id?: string; body: S['SubscriptionPlanIn'] }) =>
      id
        ? unwrap(api.PUT('/api/subscription-plans/{plan_id}', { params: { path: { plan_id: id } }, body }))
        : unwrap(api.POST('/api/subscription-plans', { body })),
    ),
    deletePlan: useAction((id: string) => unwrap(api.DELETE('/api/subscription-plans/{plan_id}', { params: { path: { plan_id: id } } }))),
    subscribe: useAction((body: S['ClubSubscriptionIn']) => unwrap(api.POST('/api/subscriptions', { body }))),
    cancelSubscription: useAction((id: string) =>
      unwrap(api.POST('/api/subscriptions/{subscription_id}/cancel', { params: { path: { subscription_id: id } } })),
    ),
    payCharge: useAction(({ id, method }: { id: string; method: MoneyMethod }) =>
      unwrap(
        api.POST('/api/subscription-charges/{charge_id}/pay', {
          params: { path: { charge_id: id } },
          body: { method, idempotency_key: newKey() },
        }),
      ),
    ),
    savePackagePlan: useAction(({ id, body }: { id?: string; body: S['PackagePlanIn'] }) =>
      id
        ? unwrap(api.PUT('/api/package-plans/{plan_id}', { params: { path: { plan_id: id } }, body }))
        : unwrap(api.POST('/api/package-plans', { body })),
    ),
    deletePackagePlan: useAction((id: string) => unwrap(api.DELETE('/api/package-plans/{plan_id}', { params: { path: { plan_id: id } } }))),
    sellPackage: useAction((body: S['PackageSaleIn']) => unwrap(api.POST('/api/customer-packages', { body }))),
    saveLoyalty: useAction((body: S['LoyaltySettingsIO']) => unwrap(api.PUT('/api/loyalty/settings', { body }))),
    savePromotion: useAction(({ id, body }: { id?: string; body: S['PromotionIn'] }) =>
      id
        ? unwrap(api.PUT('/api/promotions/{promo_id}', { params: { path: { promo_id: id } }, body }))
        : unwrap(api.POST('/api/promotions', { body })),
    ),
    chargeMessage: (id: string) =>
      unwrap(api.GET('/api/subscription-charges/{charge_id}/message', { params: { path: { charge_id: id } } })),
  }
}

export type ReadyMessage = S['ReadyMessage']
export type Template = S['TemplateOut']

/** Campos que as mensagens do clube e das campanhas podem usar. */
export const useClubFields = () =>
  useQuery({ queryKey: ['templates', 'club-fields'], queryFn: () => unwrap(api.GET('/api/message-templates/club-fields')), staleTime: Infinity })

export const useTemplates = () => useQuery({ queryKey: ['templates'], queryFn: () => unwrap(api.GET('/api/message-templates')) })

/** Cobrança, lembretes e ofertas já com os dados deste cliente. */
export const useClubMessages = (customerId: string, enabled = true) =>
  useQuery({
    queryKey: ['recurring', 'messages', customerId],
    enabled,
    queryFn: () => unwrap(api.GET('/api/customers/{customer_id}/club-messages', { params: { path: { customer_id: customerId } } })),
  })

export const useSpending = (customerId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['customer', customerId, 'spending'],
    enabled,
    queryFn: () => unwrap(api.GET('/api/customers/{customer_id}/spending', { params: { path: { customer_id: customerId } } })),
  })

/** Todos os clientes com o clube de cada um (lista de clientes e listas do Clube). */
export const useClubCustomers = () =>
  useQuery({
    queryKey: ['customers', 'table'],
    queryFn: () => unwrap(api.GET('/api/customers', { params: { query: { limit: 1000 } } })),
  })
