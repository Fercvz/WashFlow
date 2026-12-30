import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type S } from '@/api/client'

export type Insights = S['InsightsOut']
export type Numbers = S['Numbers']
export type ActionItem = S['ActionItem']
export type CampaignFilter = S['CampaignFilterIO']
export type Campaign = S['CampaignOut']
export type CampaignDetail = S['CampaignDetail']

export type StageRow = S['StageRow']

export const ikeys = {
  insights: (start: string, end: string) => ['insights', start, end] as const,
  actions: ['insights', 'actions'] as const,
  campaigns: ['campaigns'] as const,
  campaign: (id: string) => ['campaigns', id] as const,
}

export const useInsights = (start: string, end: string) =>
  useQuery({
    queryKey: ikeys.insights(start, end),
    queryFn: () => unwrap(api.GET('/api/insights', { params: { query: { start, end } } })),
  })

export const useDailyActions = (enabled = true) =>
  useQuery({ queryKey: ikeys.actions, enabled, queryFn: () => unwrap(api.GET('/api/insights/actions')), refetchInterval: 5 * 60_000 })

export const useCampaigns = () => useQuery({ queryKey: ikeys.campaigns, queryFn: () => unwrap(api.GET('/api/campaigns')) })

export const useCampaign = (id: string | null) =>
  useQuery({
    queryKey: ikeys.campaign(id ?? ''),
    enabled: !!id,
    queryFn: () => unwrap(api.GET('/api/campaigns/{campaign_id}', { params: { path: { campaign_id: id ?? '' } } })),
  })

export function useCampaignActions() {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: ikeys.campaigns })
  return {
    preview: useMutation({ mutationFn: (body: CampaignFilter) => unwrap(api.POST('/api/campaigns/preview', { body })) }),
    create: useMutation({
      mutationFn: (body: S['CampaignIn']) => unwrap(api.POST('/api/campaigns', { body })),
      onSuccess: refresh,
    }),
    markSent: useMutation({
      mutationFn: ({ campaignId, recipientId }: { campaignId: string; recipientId: string }) =>
        unwrap(
          api.POST('/api/campaigns/{campaign_id}/recipients/{recipient_id}/sent', {
            params: { path: { campaign_id: campaignId, recipient_id: recipientId } },
          }),
        ),
      onSuccess: refresh,
    }),
  }
}

export function useContacted() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: S['ContactIn']) => unwrap(api.POST('/api/insights/actions/contacted', { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ikeys.actions }),
  })
}

/** Datas no formato do campo de data (aaaa-mm-dd), no horário local. */
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export type Preset = '7d' | '30d' | 'month' | 'last-month'

export function presetRange(p: Preset, today = new Date()): [string, string] {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  if (p === 'month') return [isoDate(new Date(t.getFullYear(), t.getMonth(), 1)), isoDate(t)]
  if (p === 'last-month')
    return [isoDate(new Date(t.getFullYear(), t.getMonth() - 1, 1)), isoDate(new Date(t.getFullYear(), t.getMonth(), 0))]
  const back = new Date(t)
  back.setDate(t.getDate() - (p === '7d' ? 6 : 29))
  return [isoDate(back), isoDate(t)]
}

/** Variação em % contra o período anterior; sem base = null. */
export function delta(cur: number, prev: number): number | null {
  if (!prev) return null
  return Math.round(((cur - prev) * 100) / prev)
}

/** Tempo curto para tabela: "45m", "1h", "1h20m". Sem carros = "—". */
export function shortTime(minutes: number | null): string {
  if (minutes === null) return '—'
  if (minutes < 60) return `${minutes}m`
  const rest = minutes % 60
  return `${Math.floor(minutes / 60)}h${rest ? `${String(rest).padStart(2, '0')}m` : ''}`
}

/** Fundo do mapa de calor: um tom só (azul), do claro ao escuro. */
export const HEAT_STEPS = ['bg-slate-50', 'bg-brand-100', 'bg-brand-200', 'bg-brand-400', 'bg-brand-600', 'bg-brand-800']

export function heatStep(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0
  return Math.min(HEAT_STEPS.length - 1, 1 + Math.floor(((value / max) * (HEAT_STEPS.length - 2)) + 0.0001))
}

const DAY_NAMES = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']

/** Dia e hora com mais carros entrando, ex.: "Segunda · 6h". Nada quando não teve movimento. */
export function busiestSlot(grid: number[][]): string | null {
  let best = 0
  let day = -1
  let hour = -1
  for (const [d, row] of grid.entries())
    for (const [h, v] of row.entries())
      if (v > best) {
        best = v
        day = d
        hour = h
      }
  return day < 0 ? null : `${DAY_NAMES[day] ?? ''} · ${hour}h`
}
