import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Check, ChevronDown, MessageCircle, Plus, RotateCcw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { api, unwrap, type Establishment, type Product, type Service, type User, type VehicleType } from '@/api/client'
import { isOwner, useMe } from '@/features/auth/useMe'
import { keys, useCatalog, useEmployees } from '@/features/orders/api'
import { centsToInput, money, parseMoney, phoneBR } from '@/lib/format'
import { Button } from '@/shared/ui/Button'
import { Badge, Card, Field, PageLoader } from '@/shared/ui/primitives'
import { Sheet } from '@/shared/ui/Sheet'
import { MessageEditor } from '@/shared/ui/MessageEditor'
import { useToast } from '@/shared/ui/Toast'
import { SETTINGS_TABS } from './nav'
import { PageHeader, usePageTab } from './PageTabs'
import { BottomBar } from '@/shared/ui/BottomBar'
import { DeleteButton } from '@/shared/ui/DeleteButton'

function useSave<T>(fn: (v: T) => Promise<unknown>, invalidate: unknown[], done?: () => void) {
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: invalidate })
      toast.success('Salvo.')
      done?.()
    },
    onError: (e) => toast.error(e.message),
  })
}

/** Excluir um cadastro: some da lista; o histórico antigo continua com o nome. */
function useRemove(fn: () => Promise<unknown>, invalidate: unknown[], done: () => void, what: string) {
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: invalidate })
      toast.success(`${what} excluído.`)
      done()
    },
    onError: (e) => toast.error(e.message),
  })
}

function Row({ children, onClick, muted }: { children: ReactNode; onClick?: () => void; muted?: boolean }) {
  return (
    <button onClick={onClick} className={clsx('flex w-full flex-wrap items-center gap-4 px-5 py-4 text-left hover:bg-slate-50', muted && 'opacity-55')}>
      {children}
    </button>
  )
}

export function SettingsPage() {
  const { data: me } = useMe()
  const owner = isOwner(me)
  const tabs = SETTINGS_TABS.filter((t) => owner || !('ownerOnly' in t && t.ownerOnly))
  const [tab] = usePageTab(tabs)
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8 lg:py-8">
      <PageHeader title="Ajustes" tabs={tabs} current={tab} />
      <div className="mt-6">
        {tab === 'services' && <ServicesTab />}
        {tab === 'products' && <ProductsTab />}
        {tab === 'types' && <TypesTab />}
        {tab === 'employees' && <EmployeesTab />}
        {tab === 'messages' && <MessagesTab />}
        {tab === 'shop' && <ShopTab />}
        {tab === 'users' && <UsersTab />}
      </div>
    </div>
  )
}

// ---- Serviços e preços -----------------------------------------------------------------

function ServicesTab() {
  const catalog = useCatalog()
  const [editing, setEditing] = useState<Service | 'new' | null>(null)
  if (!catalog.data) return <PageLoader />
  const types = catalog.data.vehicle_types.filter((t) => t.active)
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        {catalog.data.services.map((s) => (
          <Card key={s.id} className={clsx('overflow-hidden', !s.active && 'opacity-50')}>
            <button onClick={() => setEditing(s)} className="flex w-full flex-col gap-2 px-4 py-3 text-left hover:bg-slate-50 active:bg-slate-50">
              <span>
                <span className="block text-lg font-bold">{s.name}</span>
                <span className="text-sm text-muted">{s.category} · {s.estimated_minutes} min{!s.active && ' · inativo'}</span>
              </span>
              <span className="flex flex-col divide-y divide-line">
                {types.map((t) => (
                  <span key={t.id} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="text-slate-600">{t.name}</span>
                    <span className="tabular font-semibold">{s.prices[t.id] != null ? money(s.prices[t.id]!) : <span className="text-slate-300">não oferecido</span>}</span>
                  </span>
                ))}
              </span>
            </button>
          </Card>
        ))}
      </div>
      <BottomBar>
        <Button size="lg" onClick={() => setEditing('new')} icon={<Plus className="size-6" />}>Novo serviço</Button>
      </BottomBar>
      {editing && <ServiceSheet service={editing === 'new' ? null : editing} types={types} onClose={() => setEditing(null)} />}
    </>
  )
}

function ServiceSheet({ service, types, onClose }: { service: Service | null; types: VehicleType[]; onClose: () => void }) {
  const [form, setForm] = useState({
    name: service?.name ?? '',
    category: service?.category ?? 'Lavagem',
    estimated_minutes: service?.estimated_minutes ?? 30,
    active: service?.active ?? true,
    description: service?.description ?? '',
  })
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(types.map((t) => [t.id, service?.prices[t.id] != null ? centsToInput(service.prices[t.id]!) : ''])),
  )
  const body = () => ({
    ...form,
    sort_order: 0,
    description: form.description || null,
    prices: Object.entries(prices)
      .map(([vehicle_type_id, v]) => ({ vehicle_type_id, price_cents: parseMoney(v) }))
      .filter((p): p is { vehicle_type_id: string; price_cents: number } => p.price_cents != null),
  })
  const save = useSave(
    () =>
      service
        ? unwrap(api.PUT('/api/services/{service_id}', { params: { path: { service_id: service.id } }, body: body() }))
        : unwrap(api.POST('/api/services', { body: body() })),
    keys.catalog as unknown as unknown[],
    onClose,
  )
  const remove = useRemove(
    () => unwrap(api.DELETE('/api/services/{service_id}', { params: { path: { service_id: service!.id } } })),
    keys.catalog as unknown as unknown[],
    onClose,
    'Serviço',
  )
  return (
    <Sheet
      open
      onClose={onClose}
      title={service ? 'Editar serviço' : 'Novo serviço'}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {service && <DeleteButton onConfirm={() => remove.mutate()} loading={remove.isPending} />}
          <Button size="lg" className="flex-1" onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={form.name.trim().length < 1}>
            Salvar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome" big className="[&>span:first-child]:text-base" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Categoria" className="[&>span:first-child]:text-base" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <Field label="Tempo (min)" className="[&>span:first-child]:text-base" type="number" value={form.estimated_minutes} onChange={(e) => setForm({ ...form, estimated_minutes: Number(e.target.value) })} />
        </div>
        <div>
          <p className="mb-2 text-base font-semibold text-slate-700">Preço por tipo de veículo (R$)</p>
          <div className="flex flex-col divide-y divide-line rounded-xl ring-1 ring-line">
            {types.map((t) => (
              <label key={t.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="text-sm text-slate-600">{t.name}</span>
                <input
                  inputMode="decimal"
                  placeholder="não oferecido"
                  aria-label={`Preço ${t.name}`}
                  value={prices[t.id] ?? ''}
                  onChange={(e) => setPrices({ ...prices, [t.id]: e.target.value })}
                  className="tabular h-11 w-36 rounded-lg bg-white px-3 text-right text-base font-semibold ring-1 ring-line placeholder:text-sm placeholder:font-normal placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500"
                />
              </label>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-3">
          <input type="checkbox" className="size-5 accent-brand-600" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          Serviço ativo (aparece na entrada)
        </label>
        {service && <p className="text-sm text-muted">Desative para tirar da entrada por um tempo. Exclua se não for mais usar: as lavagens antigas continuam com o nome.</p>}
      </div>
    </Sheet>
  )
}

// ---- Produtos e tipos ------------------------------------------------------------------

function ProductsTab() {
  const catalog = useCatalog()
  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  if (!catalog.data) return <PageLoader />
  return (
    <>
      <BottomBar>
        <Button size="lg" onClick={() => setEditing('new')} icon={<Plus className="size-6" />}>Novo produto</Button>
      </BottomBar>
      <Card className="divide-y divide-line">
        {catalog.data.products.length === 0 && <p className="p-5 text-muted">Nenhum produto. Cadastre itens vendidos no balcão, como aromatizante.</p>}
        {catalog.data.products.map((p) => (
          <Row key={p.id} onClick={() => setEditing(p)} muted={!p.active}>
            <span className="flex-1 font-bold">{p.name}</span>
            <span className="tabular font-semibold">{money(p.price_cents)}</span>
          </Row>
        ))}
      </Card>
      {editing && <SimpleSheet
        title={editing === 'new' ? 'Novo produto' : 'Editar produto'}
        initial={{ name: editing === 'new' ? '' : editing.name, price: editing === 'new' ? '' : centsToInput(editing.price_cents), active: editing === 'new' ? true : editing.active }}
        withPrice
        onClose={() => setEditing(null)}
        save={(v) => {
          const body = { name: v.name, price_cents: parseMoney(v.price) ?? 0, active: v.active }
          return editing === 'new'
            ? unwrap(api.POST('/api/products', { body }))
            : unwrap(api.PUT('/api/products/{product_id}', { params: { path: { product_id: editing.id } }, body }))
        }}
        invalidate={keys.catalog as unknown as unknown[]}
        remove={editing === 'new' ? undefined : { what: 'Produto', fn: () => unwrap(api.DELETE('/api/products/{product_id}', { params: { path: { product_id: editing.id } } })) }}
      />}
    </>
  )
}

function TypesTab() {
  const catalog = useCatalog()
  const [editing, setEditing] = useState<VehicleType | 'new' | null>(null)
  if (!catalog.data) return <PageLoader />
  return (
    <>
      <BottomBar>
        <Button size="lg" onClick={() => setEditing('new')} icon={<Plus className="size-6" />}>Novo tipo</Button>
      </BottomBar>
      <Card className="divide-y divide-line">
        {catalog.data.vehicle_types.map((t) => (
          <Row key={t.id} onClick={() => setEditing(t)} muted={!t.active}>
            <span className="flex-1 font-bold">{t.name}</span>
            {!t.active && <Badge>inativo</Badge>}
          </Row>
        ))}
      </Card>
      {editing && <SimpleSheet
        title={editing === 'new' ? 'Novo tipo de veículo' : 'Editar tipo'}
        initial={{ name: editing === 'new' ? '' : editing.name, price: '', active: editing === 'new' ? true : editing.active }}
        onClose={() => setEditing(null)}
        save={(v) => {
          const body = { name: v.name, active: v.active, sort_order: editing === 'new' ? 99 : editing.sort_order }
          return editing === 'new'
            ? unwrap(api.POST('/api/vehicle-types', { body }))
            : unwrap(api.PUT('/api/vehicle-types/{type_id}', { params: { path: { type_id: editing.id } }, body }))
        }}
        invalidate={keys.catalog as unknown as unknown[]}
        remove={editing === 'new' ? undefined : { what: 'Tipo de veículo', fn: () => unwrap(api.DELETE('/api/vehicle-types/{type_id}', { params: { path: { type_id: editing.id } } })) }}
      />}
    </>
  )
}

function EmployeesTab() {
  const employees = useEmployees(true)
  const [editing, setEditing] = useState<{ id: string; name: string; active: boolean } | 'new' | null>(null)
  return (
    <>
      <BottomBar>
        <Button size="lg" onClick={() => setEditing('new')} icon={<Plus className="size-6" />}>Novo funcionário</Button>
      </BottomBar>
      <Card className="divide-y divide-line">
        {employees.data?.map((e) => (
          <Row key={e.id} onClick={() => setEditing(e)} muted={!e.active}>
            <span className="grid size-10 place-items-center rounded-full bg-brand-50 font-bold text-brand-700">{e.name.slice(0, 1)}</span>
            <span className="flex-1 font-bold">{e.name}</span>
            <Badge tone={e.active ? 'done' : 'neutral'}>{e.active ? 'Ativo' : 'Inativo'}</Badge>
          </Row>
        ))}
      </Card>
      {editing && <SimpleSheet
        title={editing === 'new' ? 'Novo funcionário' : 'Editar funcionário'}
        initial={{ name: editing === 'new' ? '' : editing.name, price: '', active: editing === 'new' ? true : editing.active }}
        onClose={() => setEditing(null)}
        save={(v) => {
          const body = { name: v.name, active: v.active }
          return editing === 'new'
            ? unwrap(api.POST('/api/employees', { body }))
            : unwrap(api.PUT('/api/employees/{employee_id}', { params: { path: { employee_id: editing.id } }, body }))
        }}
        invalidate={['employees']}
        remove={editing === 'new' ? undefined : { what: 'Funcionário', fn: () => unwrap(api.DELETE('/api/employees/{employee_id}', { params: { path: { employee_id: editing.id } } })) }}
      />}
    </>
  )
}

type Simple = { name: string; price: string; active: boolean }

function SimpleSheet({ title, initial, withPrice, onClose, save, invalidate, remove }: {
  title: string
  initial: Simple
  withPrice?: boolean
  onClose: () => void
  save: (v: Simple) => Promise<unknown>
  invalidate: unknown[]
  /** Excluir (só ao editar): função e o nome do que é excluído, para o aviso. */
  remove?: { fn: () => Promise<unknown>; what: string }
}) {
  const [v, setV] = useState(initial)
  const m = useSave(save, invalidate, onClose)
  const del = useRemove(remove?.fn ?? (async () => null), invalidate, onClose, remove?.what ?? '')
  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          {remove && <DeleteButton onConfirm={() => del.mutate()} loading={del.isPending} />}
          <Button size="lg" className="flex-1" onClick={() => m.mutate(v)} loading={m.isPending} disabled={v.name.trim().length < 1}>
            Salvar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome" autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        {withPrice && <Field label="Preço (R$)" inputMode="decimal" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} />}
        <label className="flex items-center gap-3">
          <input type="checkbox" className="size-5 accent-brand-600" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />
          Ativo
        </label>
      </div>
    </Sheet>
  )
}

// ---- Mensagens, estabelecimento e logins -----------------------------------------------

function MessagesTab() {
  const templates = useQuery({ queryKey: ['templates'], queryFn: () => unwrap(api.GET('/api/message-templates')) })
  const { data: me } = useMe()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<string | null>(null)
  const save = useSave(
    ({ key, body }: { key: string; body: string }) => unwrap(api.PUT('/api/message-templates/{key}', { params: { path: { key } }, body: { body } })),
    ['templates'],
  )
  if (!templates.data) return <PageLoader />
  // Lista em cartão, como as outras telas: toca na mensagem para abrir o texto.
  return (
    <Card className="divide-y divide-line">
      {templates.data.map((t) => {
        const body = drafts[t.key] ?? t.body
        const isOpen = open === t.key
        return (
          <div key={t.key}>
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : t.key)}
              aria-expanded={isOpen}
              className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left sm:px-5"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
                <MessageCircle className="size-5" />
              </span>
              <span className="min-w-0 flex-1 font-bold">{t.label}</span>
              <ChevronDown className={clsx('size-5 shrink-0 text-slate-400 transition', isOpen && 'rotate-180')} />
            </button>
            {isOpen && (
              <div className="px-4 pb-4 sm:px-5">
                <MessageEditor value={body} onChange={(v) => setDrafts({ ...drafts, [t.key]: v })} fields={t.fields} shopName={me?.tenant.name} />
                <div className="mt-3 flex items-center justify-between gap-2">
                  <Button variant="ghost" onClick={() => setDrafts({ ...drafts, [t.key]: t.default_body })} icon={<RotateCcw className="size-4" />}>Texto original</Button>
                  <Button onClick={() => save.mutate({ key: t.key, body })} loading={save.isPending} icon={<Check className="size-5" />}>Salvar</Button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </Card>
  )
}

function ShopTab() {
  const shop = useQuery({ queryKey: ['establishment'], queryFn: () => unwrap(api.GET('/api/establishment')) })
  if (!shop.data) return <PageLoader />
  return <ShopForm initial={shop.data} />
}

function ShopForm({ initial }: { initial: Establishment }) {
  const [v, setV] = useState({
    name: initial.name,
    whatsapp: initial.whatsapp ? phoneBR(initial.whatsapp) : '',
    cnpj: initial.cnpj ?? '',
    address: initial.address ?? '',
    google_review_url: initial.google_review_url ?? '',
    instagram: initial.instagram ? `@${initial.instagram}` : '',
    send_welcome_email: initial.send_welcome_email,
  })
  const save = useSave(
    () => unwrap(api.PUT('/api/establishment', { body: { ...v, whatsapp: v.whatsapp || null, cnpj: v.cnpj || null, address: v.address || null, google_review_url: v.google_review_url || null, instagram: v.instagram || null } })),
    ['establishment'],
  )
  return (
    <Card className="flex max-w-2xl flex-col gap-4 p-4 pb-6 sm:p-6">
      {/* Salvar no rodapé, como nas outras telas de ajuste. */}
      <BottomBar>
        <Button size="lg" onClick={() => save.mutate(undefined)} loading={save.isPending} icon={<Check className="size-6" />}>
          Salvar
        </Button>
      </BottomBar>
      <Field label="Nome do lava-rápido" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="WhatsApp do lava-rápido" value={v.whatsapp} onChange={(e) => setV({ ...v, whatsapp: e.target.value })} />
        <Field label="CNPJ" value={v.cnpj} onChange={(e) => setV({ ...v, cnpj: e.target.value })} />
      </div>
      <Field label="Endereço" value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} />
      <Field
        label="Link de avaliação no Google"
        hint="Vai na mensagem de agradecimento e na página do cliente. Começa com https://"
        value={v.google_review_url}
        onChange={(e) => setV({ ...v, google_review_url: e.target.value })}
      />
      <Field
        label="Instagram"
        hint="Vai na mensagem de agradecimento e na página do cliente. Ex.: @gwlavacar.londrina"
        placeholder="@seuperfil"
        autoCapitalize="none"
        value={v.instagram}
        onChange={(e) => setV({ ...v, instagram: e.target.value })}
      />
      <label className="flex min-h-12 items-center gap-3 font-medium">
        <input
          type="checkbox"
          className="size-6 accent-brand-600"
          checked={v.send_welcome_email}
          onChange={(e) => setV({ ...v, send_welcome_email: e.target.checked })}
        />
        Enviar e-mail de boas-vindas com o link pessoal para cada cliente novo
      </label>
    </Card>
  )
}

function UsersTab() {
  const users = useQuery({ queryKey: ['users'], queryFn: () => unwrap(api.GET('/api/users')) })
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState<User | null>(null)
  const toggle = useSave(
    (u: User) => unwrap(api.PUT('/api/users/{user_id}/active', { params: { path: { user_id: u.id } }, body: { active: !u.active } })),
    ['users'],
  )
  const ROLE: Record<string, string> = { owner: 'Dono', attendant: 'Atendente', tablet: 'Tablet', admin: 'Admin' }
  return (
    <>
      <BottomBar>
        <Button size="lg" onClick={() => setAdding(true)} icon={<Plus className="size-6" />}>Novo login</Button>
      </BottomBar>
      <Card className="divide-y divide-line">
        {users.data?.map((u) => (
          <div key={u.id} className={clsx('flex flex-wrap items-center gap-4 px-5 py-4', !u.active && 'opacity-55')}>
            <div className="min-w-0 flex-1">
              <p className="font-bold">{u.name}</p>
              <p className="text-sm text-muted">{u.email}</p>
            </div>
            <Badge tone="brand">{ROLE[u.role]}</Badge>
            <div className="flex w-full gap-2 sm:w-auto">
              <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => setResetting(u)}>Trocar senha</Button>
              <Button variant={u.active ? 'danger' : 'secondary'} className="flex-1 sm:flex-none" onClick={() => toggle.mutate(u)}>{u.active ? 'Desativar' : 'Reativar'}</Button>
            </div>
          </div>
        ))}
      </Card>
      {adding && <NewUserSheet onClose={() => setAdding(false)} />}
      {resetting && <PasswordSheet user={resetting} onClose={() => setResetting(null)} />}
    </>
  )
}

function PasswordSheet({ user, onClose }: { user: User; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const toast = useToast()
  const save = useSave(
    () => unwrap(api.PUT('/api/users/{user_id}/password', { params: { path: { user_id: user.id } }, body: { password } })),
    ['users'],
    () => {
      toast.success('Senha trocada.')
      onClose()
    },
  )
  return (
    <Sheet open onClose={onClose} title={`Nova senha · ${user.name}`} footer={<Button size="lg" block onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={password.length < 8}>Salvar senha</Button>}>
      <Field label="Nova senha (mínimo 8 caracteres)" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
    </Sheet>
  )
}

function NewUserSheet({ onClose }: { onClose: () => void }) {
  const [v, setV] = useState({ name: '', email: '', password: '', role: 'tablet' as 'tablet' | 'attendant' | 'owner' })
  const save = useSave(() => unwrap(api.POST('/api/users', { body: v })), ['users'], onClose)
  return (
    <Sheet open onClose={onClose} title="Novo login" footer={<Button size="lg" block onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={v.password.length < 8}>Criar login</Button>}>
      <div className="flex flex-col gap-4">
        <div className="flex gap-2">
          {(['tablet', 'attendant', 'owner'] as const).map((r) => (
            <button key={r} onClick={() => setV({ ...v, role: r })} className={clsx('h-11 flex-1 rounded-xl font-semibold', v.role === r ? 'bg-brand-600 text-white' : 'bg-slate-100')}>
              {{ tablet: 'Tablet', attendant: 'Atendente', owner: 'Dono' }[r]}
            </button>
          ))}
        </div>
        <Field label="Nome" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        <Field label="E-mail de login" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
        <Field label="Senha (mínimo 8 caracteres)" type="password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} />
      </div>
    </Sheet>
  )
}
