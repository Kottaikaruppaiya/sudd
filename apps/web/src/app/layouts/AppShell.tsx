import { useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  Compass,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Scale,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../providers/AuthProvider';
import { Button, cn } from '../../components/ui/primitives';

export function AppShell({
  title,
  primaryAction,
  children,
}: {
  title: string;
  primaryAction?: ReactNode;
  children: ReactNode;
}) {
  const { user, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, show: true },
    { to: '/projects', label: 'Projects', icon: FolderKanban, show: true },
    { to: '/regulations', label: 'Regulatory Rules', icon: Scale, show: true },
    { to: '/admin/users', label: 'Admin Management', icon: Users, show: hasPermission('users:read') },
    { to: '/admin/monitoring', label: 'System Monitoring', icon: Activity, show: hasPermission('monitoring:read') },
    { to: '/settings', label: 'Settings', icon: Settings, show: true },
  ].filter((item) => item.show);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-20">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <Compass className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
          <span className="font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            ORVEXA Architect
          </span>
        </div>

        <nav aria-label="Main navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap',
                    isActive
                      ? 'bg-blue-50 text-blue-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                  )
                }
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0">
            <div className="text-sm font-medium text-slate-900 truncate">{user?.fullName}</div>
            <div className="text-xs text-slate-500 truncate">
              {user?.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin'} · {user?.email}
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start"
            onClick={handleLogout}
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </Button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-full bg-white h-full border-r border-slate-200 flex flex-col z-50">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-blue-700" aria-hidden="true" />
                <span className="font-semibold text-slate-900">ORVEXA Architect</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium',
                        isActive ? 'bg-blue-50 text-blue-800' : 'text-slate-600 hover:bg-slate-100',
                      )
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <Button variant="outline" size="sm" className="w-full" onClick={handleLogout}>
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-900 truncate">{title}</h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {primaryAction ? (
              primaryAction
            ) : location.pathname !== '/projects' ? (
              <Button size="sm" onClick={() => navigate('/projects?new=1')}>
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>New Project</span>
              </Button>
            ) : null}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
