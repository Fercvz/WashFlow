import clsx from 'clsx'
import { Check, Camera, Film, Plus } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { compressImage, MAX_VIDEO_SECONDS, videoDuration } from '@/lib/media'
import { Button } from '@/shared/ui/Button'
import { Sheet } from '@/shared/ui/Sheet'
import { useToast } from '@/shared/ui/Toast'

export const DAMAGE_TYPES = ['Risco', 'Amassado', 'Trinca', 'Pintura queimada', 'Arranhão no para-choque', 'Roda raspada']
export const BELONGINGS = ['Óculos', 'Celular', 'Documentos', 'Carteira', 'Cadeirinha', 'Eletrônicos']

export type Captured = { blob: Blob; preview: string; angle: string; fileName: string; isVideo: boolean }

/** Botão que abre a câmera do tablet direto (foto) ou a gravação (vídeo de até 60 s). */
export function CaptureButton({
  label,
  video,
  done,
  onCaptured,
  compact,
  multiple,
  className,
  icon,
}: {
  label: string
  video?: boolean
  done?: boolean
  onCaptured: (c: Captured) => void
  compact?: boolean
  /** Fotos: aceita várias de uma vez (galeria). */
  multiple?: boolean
  className?: string
  icon?: ReactNode
}) {
  const input = useRef<HTMLInputElement>(null)
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const onChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    const file = files[0]
    if (!file) return
    setBusy(true)
    try {
      if (!video && multiple) {
        for (const f of files) {
          const blob = await compressImage(f)
          onCaptured({ blob, preview: URL.createObjectURL(blob), angle: 'Foto', fileName: 'foto.jpg', isVideo: false })
        }
      } else if (video) {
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
        multiple={!video && multiple}
        className="hidden"
        onChange={onChange}
      />
      <button
        onClick={() => input.current?.click()}
        disabled={busy}
        className={clsx(
          'flex items-center justify-center rounded-2xl font-semibold transition active:scale-[0.98] disabled:opacity-50',
          // className troca o tamanho e o arranjo (evita classes do Tailwind brigando entre si).
          className ?? (compact ? 'h-12 gap-2 px-4 text-base' : 'h-24 flex-col gap-2 text-base'),
          done ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-white text-slate-700 shadow-sm ring-1 ring-line',
        )}
      >
        {icon ? icon : video ? <Film className="size-6" /> : done ? <Plus className="size-6" /> : <Camera className="size-6" />}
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
        <Button icon={<Check className="size-5" />} size="lg" block onClick={save} disabled={!type && detail.trim().length < 2}>
          Marcar dano
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-1.5">
        {DAMAGE_TYPES.map((t) => (
          <button
            key={t}
            onClick={() => setType(t === type ? null : t)}
            aria-pressed={t === type}
            className={clsx(
              'flex h-12 min-w-0 items-center justify-center rounded-xl px-2 text-sm leading-tight font-semibold transition active:scale-[0.97]',
              t === type ? 'bg-red-600 text-white' : 'bg-white text-slate-700 ring-1 ring-line',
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
        className="mt-3 h-12 w-full rounded-xl px-4 ring-1 ring-line focus:ring-2 focus:ring-brand-500"
      />
    </Sheet>
  )
}
