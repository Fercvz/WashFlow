import clsx from 'clsx'
import { Check, Trash2 } from 'lucide-react'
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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-8">
      <div className="flex flex-col gap-6">
        <section>
          <h3 className="mb-2 text-[15px] font-bold tracking-wide text-slate-500 uppercase">Fotos do carro</h3>
          <div className="grid grid-cols-2 gap-2">
            <CaptureButton
              label={draft.photos.some((p) => !p.isVideo) ? 'Mais fotos' : 'Fotos'}
              multiple
              compact
              done={draft.photos.some((p) => !p.isVideo)}
              onCaptured={(c) => set((d) => ({ ...d, photos: [...d.photos, c] }))}
            />
            <CaptureButton label="Vídeo (60 s)" video compact onCaptured={(c) => set((d) => ({ ...d, photos: [...d.photos, c] }))} />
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
          <h3 className="mb-2 text-[15px] font-bold tracking-wide text-slate-500 uppercase">Pertences deixados no carro</h3>
          {/* Grade de 3 colunas: os 6 itens cabem em duas linhas. */}
          <div className="grid grid-cols-3 gap-1.5">
            {BELONGINGS.map((b) => {
              const on = draft.belongings.split(', ').includes(b)
              return (
                <button
                  key={b}
                  onClick={() => toggleBelonging(b)}
                  aria-pressed={on}
                  className={clsx(
                    'flex h-12 min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 text-sm font-semibold transition active:scale-[0.97]',
                    on ? 'bg-brand-600 text-white' : 'bg-white text-slate-700 ring-1 ring-line',
                  )}
                >
                  {on && <Check className="size-4 shrink-0" strokeWidth={3} />}
                  <span className="truncate">{b}</span>
                </button>
              )
            })}
          </div>
        </section>

        <section>
          <label className="flex flex-col gap-1.5">
            <span className="text-[15px] font-bold tracking-wide text-slate-500 uppercase">Observações</span>
            <textarea
              value={draft.notes}
              onChange={(e) => set((d) => ({ ...d, notes: e.target.value }))}
              placeholder="Ex.: cliente pediu atenção ao banco traseiro"
              rows={3}
              className="w-full rounded-xl bg-white px-4 py-3 text-base shadow-sm ring-1 ring-line placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500"
            />
          </label>
        </section>
      </div>

      <section className="flex flex-col rounded-3xl bg-white p-4 shadow-card sm:p-5">
        <h3 className="text-[15px] font-bold tracking-wide text-slate-500 uppercase">Danos que o carro já tem</h3>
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
