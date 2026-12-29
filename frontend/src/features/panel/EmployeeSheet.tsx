import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useState } from 'react'
import { api, unwrap, type Employee } from '@/api/client'
import { isOwner, useMe } from '@/features/auth/useMe'
import { phoneBR } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { DeleteButton } from '@/shared/ui/DeleteButton'
import { Field } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { SwitchRow } from '@/shared/ui/Switch'
import { useToast } from '@/shared/ui/Toast'

/** Cadastro do funcionário (Ajustes e Equipe). O telefone só aparece para o dono. */
export function EmployeeSheet({ employee, onClose }: { employee: Employee | null; onClose: () => void }) {
  const owner = isOwner(useMe().data)
  const [v, setV] = useState({ name: employee?.name ?? '', phone: employee?.phone ? phoneBR(employee.phone) : '', active: employee?.active ?? true })
  const qc = useQueryClient()
  const toast = useToast()
  const done = (text: string) => {
    qc.invalidateQueries({ queryKey: ['employees'] })
    qc.invalidateQueries({ queryKey: ['wages'] })
    toast.success(text)
    onClose()
  }
  const onError = (e: Error) => toast.error(e.message)
  const save = useMutation({
    mutationFn: () => {
      const body = { name: v.name, active: v.active, ...(owner ? { phone: v.phone } : {}) }
      return employee
        ? unwrap(api.PUT('/api/employees/{employee_id}', { params: { path: { employee_id: employee.id } }, body }))
        : unwrap(api.POST('/api/employees', { body }))
    },
    onSuccess: () => done('Salvo.'),
    onError,
  })
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE('/api/employees/{employee_id}', { params: { path: { employee_id: id } } })),
    onSuccess: () => done('Funcionário excluído.'),
    onError,
  })
  return (
    <Sheet
      open
      onClose={onClose}
      title={employee ? 'Editar funcionário' : 'Novo funcionário'}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {employee && <DeleteButton onConfirm={() => remove.mutate(employee.id)} loading={remove.isPending} />}
          <Button icon={<Check className="size-5" />} size="lg" className="w-full sm:flex-1" onClick={() => save.mutate()} loading={save.isPending} disabled={v.name.trim().length < 2}>
            Salvar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome" autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        {owner && (
          <Field label="Telefone (opcional)" type="tel" inputMode="tel" placeholder="(43) 99999-0000" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} />
        )}
        <SwitchRow label="Ativo" checked={v.active} onChange={(active) => setV({ ...v, active })} />
      </div>
    </Sheet>
  )
}
