import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Ban, CarFront, Check, ChevronDown, KeyRound, MessageCircle, Plus, RotateCcw, ShoppingBag, Sparkles, UserRound } from 'lucide-react'
import { IconTile, List, ListRow } from '@/shared/ui/Layout'
import { useState } from 'react'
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
import { ChoicePills } from '@/shared/ui/ChoicePills'
import { SwitchRow } from '@/shared/ui/Switch'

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
      <List>
        {catalog.data.services.map((s) => {
          const offered = types.map((t) => s.prices[t.id]).filter((v): v is number => v != null)
          const from = offered.length ? Math.min(...offered) : null
          const same = offered.length > 0 && offered.every((v) => v === from)
          return (
            <ListRow
              key={s.id}
              onClick={() => setEditing(s)}
              muted={!s.active}
              leading={<IconTile icon={Sparkles} size="sm" />}
              title={s.name}
              subtitle={`${s.category} · ${s.estimated_minutes} min${s.active ? '' : ' · inativo'}`}
              trailing={
                from == null ? (
                  <span className="text-sm text-slate-400">sem preço</span>
                ) : (
                  <span className="flex flex-col items-end leading-tight">
                    {!same && <span className="text-xs text-muted">a partir de</span>}
                    <span className="tabular font-bold">{money(from)}</span>
                  </span>
                )
              }
            />
          )
        })}
      </List>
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
        <div className="flex gap-2">
          {service && <DeleteButton onConfirm={() => remove.mutate()} loading={remove.isPending} />}
          <Button icon={<Check className="size-5" />} size="lg" className="min-w-0 flex-1" onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={form.name.trim().length < 1}>
            Salvar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Categoria" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <Field label="Tempo (min)" type="number" value={form.estimated_minutes} onChange={(e) => setForm({ ...form, estimated_minutes: Number(e.target.value) })} />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-semibold text-slate-700">Preço por tipo de veículo (R$)</p>
          <div className="flex flex-col divide-y divide-line rounded-xl ring-1 ring-line">
            {types.map((t) => (
              <label key={t.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="text-[15px] font-medium">{t.name}</span>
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
        <SwitchRow label="Serviço ativo" hint="Aparece na entrada do carro" checked={form.active} onChange={(active) => setForm({ ...form, active })} />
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
      <List>
        {catalog.data.products.length === 0 && <p className="p-5 text-muted">Nenhum produto. Cadastre itens vendidos no balcão, como aromatizante.</p>}
        {catalog.data.products.map((p) => (
          <ListRow
            key={p.id}
            onClick={() => setEditing(p)}
            muted={!p.active}
            leading={<IconTile icon={ShoppingBag} size="sm" />}
            title={p.name}
            subtitle={p.active ? 'Vendido no balcão' : 'Inativo'}
            trailing={<span className="tabular font-bold">{money(p.price_cents)}</span>}
          />
        ))}
      </List>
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
          <ListRow
            key={t.id}
            onClick={() => setEditing(t)}
            muted={!t.active}
            leading={<IconTile icon={CarFront} size="sm" />}
            title={t.name}
            trailing={!t.active && <Badge>Inativo</Badge>}
          />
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
          <ListRow
            key={e.id}
            onClick={() => setEditing(e)}
            muted={!e.active}
            leading={<IconTile icon={UserRound} size="sm" />}
            title={e.name}
            trailing={<Badge tone={e.active ? 'done' : 'neutral'}>{e.active ? 'Ativo' : 'Inativo'}</Badge>}
          />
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
        <div className="flex gap-2">
          {remove && <DeleteButton onConfirm={() => del.mutate()} loading={del.isPending} />}
          <Button icon={<Check className="size-5" />} size="lg" className="min-w-0 flex-1" onClick={() => m.mutate(v)} loading={m.isPending} disabled={v.name.trim().length < 1}>
            Salvar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome" autoFocus value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        {withPrice && <Field label="Preço (R$)" inputMode="decimal" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} />}
        <SwitchRow label="Ativo" checked={v.active} onChange={(active) => setV({ ...v, active })} />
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
      <SwitchRow
        label="E-mail de boas-vindas"
        hint="Envia o link pessoal para cada cliente novo"
        checked={v.send_welcome_email}
        onChange={(send_welcome_email) => setV({ ...v, send_welcome_email })}
      />
    </Card>
  )
}

function UsersTab() {
  const users = useQuery({ queryKey: ['users'], queryFn: () => unwrap(api.GET('/api/users')) })
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState<User | null>(null)
  const [open, setOpen] = useState<User | null>(null)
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
      <List>
        {users.data?.map((u) => (
          <ListRow
            key={u.id}
            onClick={() => setOpen(u)}
            muted={!u.active}
            leading={<IconTile icon={KeyRound} size="sm" />}
            title={u.name}
            subtitle={u.email}
            trailing={<Badge tone={u.active ? 'brand' : 'neutral'}>{u.active ? ROLE[u.role] : 'Inativo'}</Badge>}
          />
        ))}
      </List>
      {open && (
        <Sheet open onClose={() => setOpen(null)} title={open.name}>
          <div className="flex flex-col gap-3">
            <p className="text-[15px] text-muted">
              {ROLE[open.role]} · {open.email}
            </p>
            <Button
              size="lg"
              variant="secondary"
              block
              icon={<KeyRound className="size-5" />}
              onClick={() => {
                setResetting(open)
                setOpen(null)
              }}
            >
              Trocar senha
            </Button>
            <Button
              size="lg"
              variant={open.active ? 'danger' : 'secondary'}
              block
              icon={open.active ? <Ban className="size-5" /> : <RotateCcw className="size-5" />}
              loading={toggle.isPending}
              onClick={() => toggle.mutate(open, { onSuccess: () => setOpen(null) })}
            >
              {open.active ? 'Desativar login' : 'Reativar login'}
            </Button>
          </div>
        </Sheet>
      )}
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
    <Sheet open onClose={onClose} title={`Nova senha · ${user.name}`} footer={<Button icon={<Check className="size-5" />} size="lg" block onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={password.length < 8}>Salvar senha</Button>}>
      <Field label="Nova senha (mínimo 8 caracteres)" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
    </Sheet>
  )
}

function NewUserSheet({ onClose }: { onClose: () => void }) {
  const [v, setV] = useState({ name: '', email: '', password: '', role: 'tablet' as 'tablet' | 'attendant' | 'owner' })
  const save = useSave(() => unwrap(api.POST('/api/users', { body: v })), ['users'], onClose)
  return (
    <Sheet open onClose={onClose} title="Novo login" footer={<Button icon={<Check className="size-5" />} size="lg" block onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={v.password.length < 8}>Criar login</Button>}>
      <div className="flex flex-col gap-4">
        <ChoicePills
          row
          label="Perfil"
          options={[
            { value: 'tablet', label: 'Tablet' },
            { value: 'attendant', label: 'Atendente' },
            { value: 'owner', label: 'Dono' },
          ]}
          value={v.role}
          onChange={(role) => setV({ ...v, role })}
        />
        <Field label="Nome" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        <Field label="E-mail de login" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
        <Field label="Senha (mínimo 8 caracteres)" type="password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} />
      </div>
    </Sheet>
  )
}
