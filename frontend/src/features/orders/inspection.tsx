import clsx from 'clsx'
import { Camera, Film, Plus } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import { compressImage, MAX_VIDEO_SECONDS, videoDuration } from '@/lib/media'
import { Button } from '@/shared/ui/Button'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'

export const ANGLES = ['Frente', 'Traseira', 'Lateral esquerda', 'Lateral direita', 'Interior']
export const DAMAGE_TYPES = ['Risco', 'Amassado', 'Trinca', 'Pintura queimada', 'Arranhão no para-choque', 'Roda raspada']
export const BELONGINGS = ['Óculos', 'Celular', 'Documentos', 'Carteira', 'Cadeirinha', 'Som/eletrônico']

export type Captured = { blob: Blob; preview: string; angle: string; fileName: string; isVideo: boolean }

/** Botão que abre a câmera do tablet direto (foto) ou a gravação (vídeo de até 60 s). */
export function CaptureButton({
  label,
  video,
  done,
  onCaptured,
  compact,
}: {
  label: string
  video?: boolean
  done?: boolean
  onCaptured: (c: Captured) => void
  compact?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const onChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      if (video) {
        const secs = await videoDuration(file)
        if (secs > MAX_VIDEO_SECONDS + 1) {
          toast.error(`O vídeo tem ${Math.round(secs)} segundos. O limite é ${MAX_VIDEO_SECONDS}.`)
          return
        }
        onCaptured({ blob: file, preview: URL.createObjectURL(file), angle: label, fileName: file.name || 'video.mp4', isVideo: true })
      } else {
        const blob = await compressImage(file)
        onCaptured({ blob, preview: URL.createObjectURL(blob), angle: label, fileName: 'foto.jpg', isVideo: false })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={video ? 'video/*' : 'image/*'}
        capture="environment"
        className="hidden"
        onChange={onChange}
      />
      <button
        onClick={() => input.current?.click()}
        disabled={busy}
        className={clsx(
          'flex items-center justify-center gap-2 rounded-2xl font-semibold transition active:scale-[0.98] disabled:opacity-50',
          compact ? 'h-12 px-4 text-base' : 'h-24 flex-col text-base',
          done ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-white text-slate-700 shadow-sm ring-1 ring-line',
        )}
      >
        {video ? <Film className="size-7" /> : done ? <Plus className="size-6" /> : <Camera className="size-7" />}
        {label}
      </button>
    </>
  )
}

/** Escolha rápida do tipo de dano depois de tocar no desenho. */
export function DamageSheet({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (text: string) => void }) {
  const [type, setType] = useState<string | null>(null)
  const [detail, setDetail] = useState('')
  const close = () => {
    setType(null)
    setDetail('')
    onClose()
  }
  const save = () => {
    const text = [type, detail.trim()].filter(Boolean).join(' · ')
    if (text.length >= 2) onSave(text)
    close()
  }
  return (
    <Sheet
      open={open}
      onClose={close}
      title="Que dano é esse?"
      footer={
        <Button size="lg" block onClick={save} disabled={!type && detail.trim().length < 2}>
          Marcar dano
        </Button>
      }
    >
      <div className="flex flex-wrap gap-2">
        {DAMAGE_TYPES.map((t) => (
          <button
            key={t}
            onClick={() => setType(t === type ? null : t)}
            className={clsx(
              'h-12 rounded-xl px-4 font-semibold',
              t === type ? 'bg-red-600 text-white' : 'bg-white ring-1 ring-line',
            )}
          >
            {t}
          </button>
        ))}
      </div>
      <input
        value={detail}
        onChange={(e) => setDetail(e.target.value)}
        placeholder="Detalhe (opcional): ex. porta do motorista"
        className="mt-4 h-12 w-full rounded-xl px-4 ring-1 ring-line focus:ring-2 focus:ring-brand-500"
      />
    </Sheet>
  )
}
