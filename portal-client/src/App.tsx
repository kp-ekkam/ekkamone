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
import ProjectDocuments from './pages/ProjectDocuments'

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } })

function Protected({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  return user ? <>{children}</> : <Navigate to="/login" replace />
}

function RoleRoute({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  if (!roles.includes(user.role)) return <Navigate to="/" replace />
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
              <Route path="revenue"  element={<RoleRoute roles={['admin','finance']}><Revenue /></RoleRoute>} />
              <Route path="expenses" element={<RoleRoute roles={['admin','finance']}><Expenses /></RoleRoute>} />
              <Route path="pl"       element={<RoleRoute roles={['admin','finance']}><PL /></RoleRoute>} />
              <Route path="reports"  element={<RoleRoute roles={['admin','finance','viewer']}><Reports /></RoleRoute>} />

              {/* Sales + Admin */}
              <Route path="sales"     element={<RoleRoute roles={['admin','sales']}><Sales /></RoleRoute>} />
              <Route path="customers" element={<RoleRoute roles={['admin','sales']}><Customers /></RoleRoute>} />
              <Route path="projects"  element={<RoleRoute roles={['admin','sales']}><Projects /></RoleRoute>} />
              <Route path="projects/:projectId/docs" element={<RoleRoute roles={['admin','sales','finance']}><ProjectDocuments /></RoleRoute>} />
              <Route path="employees" element={<RoleRoute roles={['admin','sales']}><Employees /></RoleRoute>} />

              {/* Finance + Admin */}
              <Route path="expense-masters" element={<RoleRoute roles={['admin','finance']}><ExpenseMasters /></RoleRoute>} />

              {/* Admin + Finance */}
              <Route path="data-import" element={<RoleRoute roles={['admin','finance']}><DataImport /></RoleRoute>} />

              {/* Admin only */}
              <Route path="admin" element={<RoleRoute roles={['admin']}><Admin /></RoleRoute>} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
