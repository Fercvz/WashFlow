import clsx from 'clsx'
import { KeyRound, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CarDiagram } from '@/features/orders/CarDiagram'
import { BELONGINGS, CaptureButton, DamageSheet } from '@/features/orders/inspection'
import type { Draft } from './draft'

/** Inspeção de entrada: tudo opcional. Fotos por ângulo, vídeo, desenho de danos, pertences e chave. */
export function StepPhotos({ draft, set }: { draft: Draft; set: (fn: (d: Draft) => Draft) => void }) {
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null)
  const toggleBelonging = (b: string) =>
    set((d) => {
      const list = d.belongings ? d.belongings.split(', ').filter(Boolean) : []
      const next = list.includes(b) ? list.filter((x) => x !== b) : [...list, b]
      return { ...d, belongings: next.join(', ') }
    })

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6">
        <section>
          <h3 className="text-lg font-bold">Fotos do carro</h3>
          <p className="mb-3 text-muted">Quantas quiser: frente, traseira, laterais e interior.</p>
          <div className="grid grid-cols-2 gap-3">
            <CaptureButton
              label={draft.photos.some((p) => !p.isVideo) ? 'Mais fotos' : 'Adicionar fotos'}
              multiple
              done={draft.photos.some((p) => !p.isVideo)}
              onCaptured={(c) => set((d) => ({ ...d, photos: [...d.photos, c] }))}
            />
            <CaptureButton label="Vídeo (60 s)" video onCaptured={(c) => set((d) => ({ ...d, photos: [...d.photos, c] }))} />
          </div>
          {draft.photos.length > 0 && (
            <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
              {draft.photos.map((p, i) => (
                <div key={p.preview} className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-200 animate-pop">
                  {p.isVideo ? (
                    <video src={p.preview} className="size-full object-cover" muted />
                  ) : (
                    <img src={p.preview} alt={p.angle} className="size-full object-cover" />
                  )}
                  {p.isVideo && (
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 px-2 pt-4 pb-1 text-xs font-semibold text-white">
                      Vídeo
                    </span>
                  )}
                  <button
                    onClick={() => set((d) => ({ ...d, photos: d.photos.filter((_, j) => j !== i) }))}
                    className="absolute top-1.5 right-1.5 grid size-9 place-items-center rounded-full bg-black/55 text-white"
                    aria-label="Remover"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-3 text-lg font-bold">Pertences deixados no carro</h3>
          <div className="flex flex-wrap gap-2">
            {BELONGINGS.map((b) => {
              const on = draft.belongings.split(', ').includes(b)
              return (
                <button
                  key={b}
                  onClick={() => toggleBelonging(b)}
                  className={clsx('h-12 rounded-xl px-4 font-semibold', on ? 'bg-brand-600 text-white' : 'bg-white ring-1 ring-line')}
                >
                  {b}
                </button>
              )
            })}
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-[180px_1fr]">
          <label className="flex flex-col gap-1.5">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-700">
              <KeyRound className="size-4" /> Ficha da chave
            </span>
            <input
              inputMode="numeric"
              value={draft.key_tag}
              onChange={(e) => set((d) => ({ ...d, key_tag: e.target.value.slice(0, 20) }))}
              placeholder="Nº"
              className="h-14 rounded-xl px-4 text-2xl font-bold ring-1 ring-line focus:ring-2 focus:ring-brand-500"
            />
            <span className="text-sm text-muted">Número da etiqueta presa na chave do cliente.</span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-slate-700">Observações</span>
            <input
              value={draft.notes}
              onChange={(e) => set((d) => ({ ...d, notes: e.target.value }))}
              placeholder="Ex.: cliente pediu atenção ao banco traseiro"
              className="h-14 rounded-xl px-4 text-base ring-1 ring-line focus:ring-2 focus:ring-brand-500"
            />
          </label>
        </section>
      </div>

      <section className="flex flex-col rounded-3xl bg-white p-5 shadow-card">
        <h3 className="text-lg font-bold">Danos que o carro já tem</h3>
        <p className="mb-3 text-muted">Toque no desenho onde está o dano.</p>
        <div className="flex flex-1 items-center justify-center">
          <CarDiagram
            marks={draft.damages}
            onTap={(x, y) => setPending({ x, y })}
            onMarkTap={(i) => set((d) => ({ ...d, damages: d.damages.filter((_, j) => j !== i) }))}
          />
        </div>
        {draft.damages.length > 0 && (
          <ol className="mt-3 flex flex-col gap-1.5">
            {draft.damages.map((m, i) => (
              <li key={i} className="flex items-center gap-2 text-[15px]">
                <span className="grid size-6 place-items-center rounded-full bg-red-600 text-xs font-bold text-white">{i + 1}</span>
                {m.description}
              </li>
            ))}
            <li className="text-sm text-muted">Toque num ponto vermelho para removê-lo.</li>
          </ol>
        )}
      </section>

      <DamageSheet
        open={!!pending}
        onClose={() => setPending(null)}
        onSave={(text) => pending && set((d) => ({ ...d, damages: [...d.damages, { ...pending, description: text }] }))}
      />
    </div>
  )
}
