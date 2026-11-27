import { ClipboardCheck, FilePlus2, LayoutDashboard, LogOut, ShieldCheck } from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function AppLayout() {
  const { user, logout, hasRole } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <span className="block text-sm font-bold tracking-tight text-slate-900">
                  PEP Brands PO Portal
                </span>
                <span className="block text-[11px] font-medium text-slate-500">
                  mCaffeine &bull; HYPHEN
                </span>
              </div>
            </Link>

            <nav className="hidden items-center gap-1 md:flex">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <LayoutDashboard className="h-4 w-4" />
                Dashboard
              </NavLink>

              {hasRole('creator') && (
                <NavLink
                  to="/pos/new"
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-brand-50 text-brand-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <FilePlus2 className="h-4 w-4" />
                  Create PO
                </NavLink>
              )}

              {hasRole('approver') && (
                <NavLink
                  to="/approvals"
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-brand-50 text-brand-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <ClipboardCheck className="h-4 w-4" />
                  Approval Queue
                </NavLink>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <div className="hidden items-center gap-2 sm:flex">
                <div className="text-right">
                  <div className="text-sm font-semibold text-slate-800">{user.username}</div>
                  <div className="text-xs text-slate-500">{user.email}</div>
                </div>
                <div className="flex gap-1">
                  {user.roles.map((role) => (
                    <span
                      key={role}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-700 ring-1 ring-inset ring-slate-200"
                    >
                      {role}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>
        <nav className="flex items-center gap-1 border-t border-slate-100 px-4 py-2 md:hidden">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600'
              }`
            }
          >
            Dashboard
          </NavLink>
          {hasRole('creator') && (
            <NavLink
              to="/pos/new"
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600'
                }`
              }
            >
              Create PO
            </NavLink>
          )}
          {hasRole('approver') && (
            <NavLink
              to="/approvals"
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600'
                }`
              }
            >
              Approval Queue
            </NavLink>
          )}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}
