import createClient from 'openapi-fetch'
import type { components, paths } from './schema'

/** Cliente da API gerado a partir do OpenAPI do backend: se a API mudar, o TypeScript acusa. */
export const api = createClient<paths>({
  baseUrl: '',
  credentials: 'include',
  // Endereço do app, para a API montar os links que vão para o cliente no WhatsApp.
  headers: { 'X-App-Origin': typeof window === 'undefined' ? '' : window.location.origin },
})

export type S = components['schemas']
export type Me = S['MeOut']
export type Catalog = S['CatalogOut']
export type Service = S['ServiceOut']
export type VehicleType = S['VehicleTypeOut']
export type Product = S['ProductOut']
export type Employee = S['EmployeeOut']
export type VehicleCard = S['VehicleCard']
export type Order = S['OrderOut']
export type OrderCard = S['OrderCard']
export type Board = S['BoardOut']
export type Dashboard = S['DashboardOut']
export type CustomerListItem = S['CustomerListItem']
export type CustomerDetail = S['CustomerDetail']
export type CustomerIn = S['CustomerIn']
export type ItemIn = S['ItemIn']
export type PaymentMethod = S['PaymentMethod']
export type CancelRequest = S['CancelRequestOut']
export type Template = S['TemplateOut']
export type User = S['UserOut']
export type Establishment = S['EstablishmentOut']
export type Extra = S['ExtraOut']
export type Portal = S['PortalOut']
export type PortalOrder = S['PortalOrder']
export type PortalExtra = S['PortalExtra']

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message)
  }
}

type Result<T> = { data?: T; error?: unknown; response: Response }

/** Devolve os dados ou lança um erro com a mensagem pronta para o usuário. */
export async function unwrap<T>(promise: Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await promise
  if (response.ok && data !== undefined) return data
  throw toApiError(error, response.status)
}

export function toApiError(error: unknown, status: number): ApiError {
  const body = error as { error?: { code?: string; message?: string }; detail?: unknown } | undefined
  if (body?.error?.message) return new ApiError(body.error.message, status, body.error.code)
  if (status === 422) {
    const detail = Array.isArray(body?.detail) ? (body.detail[0] as { msg?: string }) : undefined
    const msg = detail?.msg?.replace(/^Value error, /, '')
    return new ApiError(msg ?? 'Confira os dados preenchidos.', status, 'validation')
  }
  if (status === 0 || status >= 500) {
    return new ApiError('Não foi possível falar com o servidor. Verifique a internet e tente de novo.', status)
  }
  return new ApiError('Algo deu errado. Tente de novo.', status)
}

/** Envio de arquivo (foto/vídeo) com progresso, fora do openapi-fetch. */
export function uploadMedia(
  orderId: string,
  file: Blob,
  fileName: string,
  angle: string | null,
  actingEmployeeId: string | null,
  onProgress?: (fraction: number) => void,
): Promise<S['MediaOut']> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('file', file, fileName)
    if (angle) form.append('angle', angle)
    if (actingEmployeeId) form.append('acting_employee_id', actingEmployeeId)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `/api/orders/${orderId}/media`)
    xhr.withCredentials = true
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onload = () => {
      let body: unknown
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        body = undefined
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as S['MediaOut'])
      else reject(toApiError(body, xhr.status))
    }
    xhr.onerror = () => reject(toApiError(undefined, 0))
    xhr.send(form)
  })
}

export const newKey = () => crypto.randomUUID().replace(/-/g, '')
