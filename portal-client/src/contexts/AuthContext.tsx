import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import api from '../lib/api'

export type Role = 'admin' | 'finance' | 'sales' | 'viewer'

interface User { id: number; name: string; email: string; role: Role }
interface AuthCtx {
  user: User | null
  permissions: string[]
  login: (email: string, password: string) => Promise<void>
  logout: () => void
  hasRole: (...roles: Role[]) => boolean
  hasPermission: (slug: string) => boolean
}

const AuthContext = createContext<AuthCtx>(null!)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try { return JSON.parse(localStorage.getItem('user') || 'null') } catch { return null }
  })
  const [permissions, setPermissions] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('permissions') || '[]') } catch { return [] }
  })

  useEffect(() => {
    if (!user) return
    api.get('/rbac/my-permissions').then(({ data: perms }) => {
      localStorage.setItem('permissions', JSON.stringify(perms))
      setPermissions(perms)
    }).catch(() => {})
  }, [])

  async function login(email: string, password: string) {
    const { data } = await api.post('/auth/login', { email, password })
    localStorage.setItem('token', data.token)
    localStorage.setItem('user', JSON.stringify(data.user))
    setUser(data.user)
    try {
      const { data: perms } = await api.get('/rbac/my-permissions')
      localStorage.setItem('permissions', JSON.stringify(perms))
      setPermissions(perms)
    } catch {
      localStorage.setItem('permissions', '[]')
      setPermissions([])
    }
  }

  function logout() {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    localStorage.removeItem('permissions')
    setUser(null)
    setPermissions([])
  }

  function hasRole(...roles: Role[]) {
    if (!user) return false
    return roles.some(r => r.toLowerCase() === (user.role as string).toLowerCase())
  }

  function hasPermission(slug: string) {
    if (!user) return false
    if ((user.role as string).toLowerCase() === 'admin') return true
    return permissions.includes(slug)
  }

  return <AuthContext.Provider value={{ user, permissions, login, logout, hasRole, hasPermission }}>{children}</AuthContext.Provider>
}

export function useAuth() { return useContext(AuthContext) }
