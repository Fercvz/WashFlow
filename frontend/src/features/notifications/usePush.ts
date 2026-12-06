import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { api, unwrap } from '@/api/client'

const supported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4)
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** Avisos no aparelho: pedido de cancelamento, serviço extra aprovado pelo cliente. */
export function usePush() {
  const config = useQuery({
    queryKey: ['push-config'],
    queryFn: () => unwrap(api.GET('/api/push/config')),
    staleTime: Infinity,
    enabled: supported(),
  })
  const [active, setActive] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!supported()) return
    currentSubscription()
      .then((s) => setActive(!!s && Notification.permission === 'granted'))
      .catch(() => setActive(false))
  }, [])

  const enable = useCallback(async () => {
    const key = config.data?.public_key
    if (!key) return
    setBusy(true)
    try {
      if ((await Notification.requestPermission()) !== 'granted') {
        throw new Error('Os avisos foram bloqueados. Libere nas configurações do navegador.')
      }
      const reg = await navigator.serviceWorker.ready
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }))
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
      await unwrap(api.POST('/api/push/subscriptions', { body: { endpoint: json.endpoint, keys: json.keys } }))
      setActive(true)
    } finally {
      setBusy(false)
    }
  }, [config.data])

  const disable = useCallback(async () => {
    setBusy(true)
    try {
      const sub = await currentSubscription()
      if (sub) {
        await unwrap(api.POST('/api/push/subscriptions/remove', { body: { endpoint: sub.endpoint } }))
        await sub.unsubscribe()
      }
      setActive(false)
    } finally {
      setBusy(false)
    }
  }, [])

  return { available: supported() && !!config.data?.enabled, active, busy, enable, disable }
}
