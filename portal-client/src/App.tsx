import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import type { Role } from './contexts/AuthContext'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Revenue from './pages/Revenue'
import Expenses from './pages/Expenses'
import PL from './pages/PL'
import Customers from './pages/Customers'
import Projects from './pages/Projects'
import Sales from './pages/Sales'
import Employees from './pages/Employees'
import ExpenseMasters from './pages/ExpenseMasters'
import DataImport from './pages/DataImport'
import Reports from './pages/Reports'
import Admin from './pages/Admin'
import ProjectDetail from './pages/ProjectDetail'
import Billing from './pages/Billing'
import Delivery from './pages/Delivery'

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } })

function Protected({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  return user ? <>{children}</> : <Navigate to="/login" replace />
}

function RoleRoute({ roles, permission, children }: { roles?: Role[]; permission?: string | string[]; children: React.ReactNode }) {
  const { user, hasRole, hasPermission } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  const perms = permission == null ? [] : Array.isArray(permission) ? permission : [permission]
  const allowed = perms.some(p => hasPermission(p)) || (roles && hasRole(...roles))
  if (!allowed) return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<Protected><Layout /></Protected>}>
              {/* All authenticated users */}
              <Route index element={<Dashboard />} />

              {/* Finance + Admin */}
              <Route path="revenue"  element={<RoleRoute roles={['admin','finance']} permission="view_revenue"><Revenue /></RoleRoute>} />
              <Route path="pl"       element={<RoleRoute roles={['admin','finance']} permission="view_pl"><PL /></RoleRoute>} />
              <Route path="billing"  element={<RoleRoute permission="view_billing"><Billing /></RoleRoute>} />
              <Route path="expenses/payroll" element={<RoleRoute roles={['admin','finance']} permission="view_expenses"><Expenses section="payroll" /></RoleRoute>} />
              <Route path="expenses/opex"    element={<RoleRoute roles={['admin','finance']} permission="view_expenses"><Expenses section="opex" /></RoleRoute>} />
              <Route path="expenses/capex"   element={<RoleRoute roles={['admin','finance']} permission="view_expenses"><Expenses section="capex" /></RoleRoute>} />
              <Route path="expenses"         element={<Navigate to="expenses/payroll" replace />} />
              <Route path="reports"  element={<RoleRoute roles={['admin','finance','viewer']} permission="view_reports"><Reports /></RoleRoute>} />

              {/* Sales + Admin */}
              <Route path="sales"     element={<RoleRoute roles={['admin','sales']} permission="view_sales"><Sales /></RoleRoute>} />
              <Route path="customers" element={<RoleRoute roles={['admin','sales']} permission="view_customers"><Customers /></RoleRoute>} />
              <Route path="projects"  element={<RoleRoute roles={['admin','sales']} permission="view_projects"><Projects /></RoleRoute>} />
              <Route path="projects/:projectId" element={<RoleRoute roles={['admin','sales','finance']} permission={['view_projects','view_revenue','view_documents','view_billing']}><ProjectDetail /></RoleRoute>} />
              <Route path="projects/:projectId/docs" element={<RoleRoute roles={['admin','sales','finance']} permission={['view_projects','view_revenue','view_documents','view_billing']}><ProjectDetail /></RoleRoute>} />
              <Route path="employees" element={<RoleRoute roles={['admin','sales']} permission="view_employees"><Employees /></RoleRoute>} />
              <Route path="delivery"  element={<RoleRoute permission="view_delivery"><Delivery /></RoleRoute>} />

              {/* Finance + Admin */}
              <Route path="expense-masters" element={<RoleRoute roles={['admin','finance']} permission="view_expense_masters"><ExpenseMasters /></RoleRoute>} />

              {/* Admin + Finance */}
              <Route path="data-import" element={<RoleRoute roles={['admin','finance']} permission="data_import"><DataImport /></RoleRoute>} />

              {/* Admin only */}
              <Route path="admin" element={<RoleRoute roles={['admin']} permission="admin_users"><Admin /></RoleRoute>} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
