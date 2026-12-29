import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type S } from '@/api/client'

export type Wage = S['WageOut']
export type WageIn = S['WageIn']
export type Presence = S['Presence']
export type DayRow = S['WageDayRow']
export type WagesReport = S['WagesReportOut']

export const PRESENCE_LABELS: Record<Presence, string> = { full: 'Dia inteiro', half: 'Meio dia', absent: 'Não veio' }

export const useWageDay = (day: string) =>
  useQuery({ queryKey: ['wages', 'day', day], queryFn: () => unwrap(api.GET('/api/daily-wages/days/{day}', { params: { path: { day } } })) })

export const useWagesReport = (start: string, end: string, employeeId: string) =>
  useQuery({
    queryKey: ['wages', 'report', start, end, employeeId],
    queryFn: () => unwrap(api.GET('/api/daily-wages/report', { params: { query: { start, end, employee_id: employeeId || undefined } } })),
    // Trocar o funcionário não pisca a tela.
    placeholderData: (previous) => previous,
  })

export function useWageActions() {
  const qc = useQueryClient()
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['wages'] })
    qc.invalidateQueries({ queryKey: ['insights'] })
  }
  type Where = { day: string; employeeId: string }
  return {
    save: useMutation({
      mutationFn: ({ day, employeeId, body }: Where & { body: WageIn }) =>
        unwrap(api.PUT('/api/daily-wages/days/{day}/{employee_id}', { params: { path: { day, employee_id: employeeId } }, body })),
      onSuccess: refresh,
    }),
    clear: useMutation({
      mutationFn: ({ day, employeeId }: Where) =>
        unwrap(api.DELETE('/api/daily-wages/days/{day}/{employee_id}', { params: { path: { day, employee_id: employeeId } } })),
      onSuccess: refresh,
    }),
    settle: useMutation({
      mutationFn: (body: S['WageSettleIn']) => unwrap(api.POST('/api/daily-wages/settle', { body })),
      onSuccess: refresh,
    }),
  }
}
