import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import type { Role } from '../contexts/AuthContext'
import {
  LayoutDashboard, TrendingUp, Receipt, BarChart3,
  Building2, FolderKanban, Settings, LogOut, FileText,
  UserCheck, Layers, Rocket, Upload
} from 'lucide-react'

interface NavItem {
  label: string; to: string; icon: any; section: string | null
  roles?: Role[]
}

const nav: NavItem[] = [
  { label: 'Dashboard',       to: '/',                icon: LayoutDashboard, section: 'Overview' },
  { label: 'Revenue',         to: '/revenue',         icon: TrendingUp,      section: 'Finance',   roles: ['admin','finance'] },
  { label: 'Expenses',        to: '/expenses',        icon: Receipt,         section: null,         roles: ['admin','finance'] },
  { label: 'P&L',             to: '/pl',              icon: FileText,        section: null,         roles: ['admin','finance'] },
  { label: 'Sales Engine',    to: '/sales',           icon: Rocket,          section: 'Sales',      roles: ['admin','sales'] },
  { label: 'Customers',       to: '/customers',       icon: Building2,       section: null,         roles: ['admin','sales'] },
  { label: 'Projects',        to: '/projects',        icon: FolderKanban,    section: null,         roles: ['admin','sales'] },
  { label: 'Employees',       to: '/employees',       icon: UserCheck,       section: null,         roles: ['admin','sales'] },
  { label: 'Expense Masters', to: '/expense-masters', icon: Layers,          section: 'Masters',    roles: ['admin','finance'] },
  { label: 'Data Import',     to: '/data-import',     icon: Upload,           section: null,         roles: ['admin','finance'] },
  { label: 'Reports',         to: '/reports',         icon: BarChart3,       section: 'Analytics',  roles: ['admin','finance','viewer'] },
  { label: 'Admin',           to: '/admin',           icon: Settings,        section: 'Settings',   roles: ['admin'] },
]

function roleBadge(role: Role) {
  return { admin: 'danger', finance: 'blue', sales: 'success', viewer: 'neutral' }[role] ?? 'neutral'
}

export default function Layout() {
  const { user, logout } = useAuth()
  const location = useLocation()

  const visibleNav = nav.filter(item =>
    !item.roles || (user && item.roles.includes(user.role as Role))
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
              <span className={`badge badge-${roleBadge(user.role as Role)}`} style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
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
            <span className="text-muted text-sm">FY 2025–26</span>
          </div>
        </div>
        <main className="page">
          <Outlet />
        </main>
      </div>
    </>
  )
}
