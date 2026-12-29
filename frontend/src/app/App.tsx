import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { LoginPage } from '@/features/auth/LoginPage'
import { isOwner, isStaff, useMe } from '@/features/auth/useMe'
import { OrderDetail } from '@/features/orders/OrderDetail'
import { UploadIndicator, UploadProvider } from '@/features/orders/uploads'
import { CustomerPage, CustomersPage } from '@/features/panel/CustomersPage'
import { OrdersPage } from '@/features/panel/OrdersPage'
import { PanelShell } from '@/features/panel/PanelShell'
import { SettingsPage } from '@/features/panel/SettingsPage'
import { PortalPage } from '@/features/portal/PortalPage'
import { AdminPage } from '@/features/admin/AdminPage'
import { InsightsPage } from '@/features/insights/InsightsPage'
import { ClubPeoplePage } from '@/features/recurring/ClubPeoplePage'
import { ClubPage } from '@/features/recurring/ClubPage'
import { AgendaPage } from '@/features/scheduling/AgendaPage'
import { AppointmentPage } from '@/features/scheduling/AppointmentPage'
import { BookingPage } from '@/features/scheduling/BookingPage'
import { WagesPage } from '@/features/wages/WagesPage'
import { TodayPage } from '@/features/panel/TodayPage'
import { EntryWizard } from '@/features/tablet/entry/EntryWizard'
import { TabletHome } from '@/features/tablet/TabletHome'
import { TabletShell } from '@/features/tablet/TabletShell'
import { PageLoader } from '@/shared/ui/primitives'
import { homeFor } from './routes'

function Guard({ staffOnly, ownerOnly, children }: { staffOnly?: boolean; ownerOnly?: boolean; children: ReactNode }) {
  const { data: me, isLoading } = useMe()
  if (isLoading) return <PageLoader />
  if (!me) return <Navigate to="/entrar" replace />
  if (staffOnly && !isStaff(me)) return <Navigate to={homeFor(me)} replace />
  if (ownerOnly && !isOwner(me)) return <Navigate to={homeFor(me)} replace />
  return <>{children}</>
}

function Home() {
  const { data: me, isLoading } = useMe()
  if (isLoading) return <PageLoader />
  return <Navigate to={me ? homeFor(me) : '/entrar'} replace />
}

/** Link dos avisos (push): abre a OS na área certa de quem está logado. */
function OrderRedirect() {
  const { id } = useParams()
  const { data: me, isLoading } = useMe()
  if (isLoading) return <PageLoader />
  if (!me) return <Navigate to="/entrar" replace />
  return <Navigate to={`${isStaff(me) ? '/painel' : '/patio'}/os/${id}`} replace />
}

/** Link dos avisos de agendamento: tablet vai ao Início, dono e atendente à Agenda. */
function AgendaRedirect() {
  const { data: me, isLoading } = useMe()
  if (isLoading) return <PageLoader />
  if (!me) return <Navigate to="/entrar" replace />
  return <Navigate to={isStaff(me) ? '/painel/agenda' : '/patio'} replace />
}

export function App() {
  return (
    <BrowserRouter>
      <UploadProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/entrar" element={<LoginPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/c/:slug" element={<BookingPage />} />
          <Route path="/c/:slug/m/:token" element={<PortalPage />} />
          <Route path="/c/:slug/m/:token/historico" element={<PortalPage history />} />
          <Route path="/c/:slug/a/:token" element={<AppointmentPage />} />
          <Route path="/agenda" element={<AgendaRedirect />} />
          <Route path="/os/:id" element={<OrderRedirect />} />
          <Route
            path="/patio"
            element={
              <Guard>
                <TabletShell />
              </Guard>
            }
          >
            <Route index element={<TabletHome />} />
            <Route path="entrada" element={<EntryWizard />} />
            <Route path="os/:id" element={<OrderDetail backTo="/patio" />} />
          </Route>
          <Route
            path="/painel"
            element={
              <Guard staffOnly>
                <PanelShell />
              </Guard>
            }
          >
            <Route index element={<TodayPage />} />
            <Route path="agenda" element={<AgendaPage />} />
            <Route path="ordens" element={<OrdersPage />} />
            <Route path="os/:id" element={<OrderDetail backTo="/painel/ordens" />} />
            <Route path="clube" element={<ClubPage />} />
            <Route path="clube/:kind/:id?" element={<ClubPeoplePage />} />
            <Route
              path="equipe"
              element={
                <Guard ownerOnly>
                  <WagesPage />
                </Guard>
              }
            />
            <Route path="numeros" element={<InsightsPage />} />
            <Route path="clientes" element={<CustomersPage />} />
            <Route path="clientes/:id" element={<CustomerPage />} />
            <Route path="ajustes" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Home />} />
        </Routes>
        <UploadIndicator />
      </UploadProvider>
    </BrowserRouter>
  )
}
