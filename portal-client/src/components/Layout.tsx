import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import type { Role } from '../contexts/AuthContext'
import {
  LayoutDashboard, TrendingUp, Receipt, BarChart3,
  Building2, FolderKanban, Settings, LogOut, FileText,
  UserCheck, Layers, Rocket, Upload, ClipboardList,
  Wallet, Package, ReceiptText
} from 'lucide-react'

interface NavItem {
  label: string; to: string; icon: any; section: string | null
  permission?: string
}

const nav: NavItem[] = [
  { label: 'Dashboard',       to: '/',                icon: LayoutDashboard, section: 'Overview' },
  { label: 'Revenue',         to: '/revenue',              icon: TrendingUp,  section: 'Finance',    permission: 'view_revenue' },
  { label: 'P&L',             to: '/pl',                   icon: FileText,    section: null,          permission: 'view_pl' },
  { label: 'POs & Invoices',  to: '/billing',              icon: ReceiptText, section: null,          permission: 'view_billing' },
  { label: 'Payroll',         to: '/expenses/payroll',     icon: Wallet,      section: 'Expenses',    permission: 'view_expenses' },
  { label: 'Other OpEx',      to: '/expenses/opex',        icon: Receipt,     section: null,          permission: 'view_expenses' },
  { label: 'CapEx',           to: '/expenses/capex',       icon: Package,     section: null,          permission: 'view_expenses' },
  { label: 'Sales Engine',    to: '/sales',           icon: Rocket,          section: 'Sales',       permission: 'view_sales' },
  { label: 'Customers',       to: '/customers',       icon: Building2,       section: null,          permission: 'view_customers' },
  { label: 'Projects',        to: '/projects',        icon: FolderKanban,    section: null,          permission: 'view_projects' },
  { label: 'Employees',       to: '/employees',       icon: UserCheck,       section: null,          permission: 'view_employees' },
  { label: 'Delivery',        to: '/delivery',        icon: ClipboardList,   section: 'Delivery',    permission: 'view_delivery' },
  { label: 'Expense Masters', to: '/expense-masters', icon: Layers,          section: 'Masters',     permission: 'view_expense_masters' },
  { label: 'Data Import',     to: '/data-import',     icon: Upload,          section: null,          permission: 'data_import' },
  { label: 'Reports',         to: '/reports',         icon: BarChart3,       section: 'Analytics',   permission: 'view_reports' },
  { label: 'Admin',           to: '/admin',           icon: Settings,        section: 'Settings',    permission: 'admin_users' },
]

function roleBadge(role: string) {
  return ({ admin: 'danger', finance: 'blue', sales: 'success', viewer: 'neutral' } as Record<string, string>)[role.toLowerCase()] ?? 'neutral'
}

export default function Layout() {
  const { user, logout, hasPermission } = useAuth()
  const location = useLocation()

  const visibleNav = nav.filter(item =>
    !item.permission || hasPermission(item.permission)
  )

  const active = visibleNav.find(n => n.to === '/' ? location.pathname === '/' : location.pathname.startsWith(n.to))

  return (
    <>
      <aside className="sidebar">
        <div className="sidebar-logo">
          <h1>EkkamOne</h1>
          <p>Business Portal</p>
        </div>
        <nav>
          {visibleNav.map((item, i) => {
            const Icon = item.icon
            const prevSection = i > 0 ? visibleNav[i - 1].section : null
            return (
              <span key={item.to}>
                {item.section && item.section !== prevSection && (
                  <div className="nav-section">{item.section}</div>
                )}
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                >
                  <Icon size={16} />
                  {item.label}
                </NavLink>
              </span>
            )
          })}
        </nav>
        <div className="sidebar-footer">
          <div className="user-name">{user?.name}</div>
          <div className="user-email">{user?.email}</div>
          {user?.role && (
            <div style={{ marginBottom: 6 }}>
              <span className={`badge badge-${roleBadge(user.role as string)}`} style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {user.role}
              </span>
            </div>
          )}
          <button className="btn btn-ghost btn-sm" onClick={logout} style={{ color: '#6b7280', paddingLeft: 0 }}>
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </aside>

      <div className="main-wrap">
        <div className="topbar">
          <h2>{active?.label ?? 'EkkamOne'}</h2>
          <div className="topbar-right">
            <span className="text-muted text-sm">FY 2026–27</span>
          </div>
        </div>
        <main className="page">
          <Outlet />
        </main>
      </div>
    </>
  )
}
