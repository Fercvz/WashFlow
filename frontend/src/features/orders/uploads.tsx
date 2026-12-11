import { useQueryClient } from '@tanstack/react-query'
import { CloudUpload, RotateCw } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { uploadMedia } from '@/api/client'
import { keys } from './api'

export type UploadTask = {
  id: string
  orderId: string
  blob: Blob
  fileName: string
  angle: string | null
  actor: string | null
  preview: string
  progress: number
  status: 'waiting' | 'sending' | 'done' | 'failed'
  error?: string
}

type Ctx = {
  tasks: UploadTask[]
  enqueue: (orderId: string, items: Omit<UploadTask, 'id' | 'orderId' | 'progress' | 'status'>[]) => void
  retry: (id: string) => void
}

const UploadContext = createContext<Ctx | null>(null)

/** Fila de envio de fotos e vídeos. Continua enviando enquanto o atendente segue
 *  trabalhando; se a internet falhar, a foto fica guardada e é tentada de novo. */
export function UploadProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<UploadTask[]>([])
  const qc = useQueryClient()
  const running = useRef(false)

  const patch = useCallback((id: string, p: Partial<UploadTask>) => {
    setTasks((all) => all.map((t) => (t.id === id ? { ...t, ...p } : t)))
  }, [])

  useEffect(() => {
    if (running.current) return
    const next = tasks.find((t) => t.status === 'waiting')
    if (!next) return
    running.current = true
    patch(next.id, { status: 'sending', progress: 0 })
    uploadMedia(next.orderId, next.blob, next.fileName, next.angle, next.actor, (f) => patch(next.id, { progress: f }))
      .then(() => {
        patch(next.id, { status: 'done', progress: 1 })
        qc.invalidateQueries({ queryKey: keys.order(next.orderId) })
      })
      .catch((e: Error) => patch(next.id, { status: 'failed', error: e.message }))
      .finally(() => {
        running.current = false
        setTasks((all) => [...all]) // dispara a próxima
      })
  }, [tasks, patch, qc])

  // Tenta de novo sozinho quando a internet volta.
  useEffect(() => {
    const online = () => setTasks((all) => all.map((t) => (t.status === 'failed' ? { ...t, status: 'waiting' } : t)))
    window.addEventListener('online', online)
    return () => window.removeEventListener('online', online)
  }, [])

  const enqueue: Ctx['enqueue'] = (orderId, items) =>
    setTasks((all) => [
      ...all.filter((t) => t.status !== 'done'),
      ...items.map((i) => ({ ...i, id: crypto.randomUUID(), orderId, progress: 0, status: 'waiting' as const })),
    ])

  const retry = (id: string) => patch(id, { status: 'waiting', error: undefined })

  return <UploadContext.Provider value={{ tasks, enqueue, retry }}>{children}</UploadContext.Provider>
}

export function useUploads() {
  const ctx = useContext(UploadContext)
  if (!ctx) throw new Error('UploadProvider ausente')
  return ctx
}

/** Indicador discreto no canto: quantos arquivos faltam e botão de tentar de novo. */
export function UploadIndicator() {
  const { tasks, retry } = useUploads()
  const pending = tasks.filter((t) => t.status === 'waiting' || t.status === 'sending')
  const failed = tasks.filter((t) => t.status === 'failed')
  if (!pending.length && !failed.length) return null
  return (
    <div className="fixed right-4 bottom-28 z-40 flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-float ring-1 ring-line animate-up">
      {failed.length > 0 ? (
        <>
          <span className="text-sm font-semibold text-red-600">{failed.length} arquivo(s) não enviado(s)</span>
          <button
            onClick={() => failed.forEach((t) => retry(t.id))}
            className="flex h-10 items-center gap-1.5 rounded-xl bg-red-50 px-3 text-sm font-bold text-red-700"
          >
            <RotateCw className="size-4" /> Tentar de novo
          </button>
        </>
      ) : (
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-600">
          <CloudUpload className="size-5 animate-pulse text-brand-600" /> Enviando {pending.length} arquivo(s)…
        </span>
      )}
    </div>
  )
}
