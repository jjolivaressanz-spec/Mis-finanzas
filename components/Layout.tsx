import {
  PieChart,
  BrainCircuit,
  Menu,
  X,
  Sun,
  Moon,
  Table2,
  BookOpen,
  TrendingUp,
  Upload,
  LogOut,
  BarChart3,
  Settings,
  Search,
  Pin,
} from 'lucide-react';
import React, { useMemo } from 'react';
import { ViewState } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useFinanceData } from '../contexts/FinanceDataContext';

interface NavItem {
  id: ViewState;
  label: string;
  icon: React.ElementType;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

interface LayoutProps {
  currentView: ViewState;
  onNavigate: (view: ViewState) => void;
  onOpenSearch: () => void;
  children: React.ReactNode;
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Dashboards',
    items: [
      { id: 'dashboard', label: 'Análisis Mensual', icon: PieChart },
      { id: 'accounts', label: 'Estado de Cuentas', icon: TrendingUp },
      { id: 'analysis', label: 'Análisis Anual', icon: Table2 },
      { id: 'evolution', label: 'Estudios de Evolución', icon: BarChart3 },
    ],
  },
  {
    title: 'Clasificación',
    items: [
      { id: 'training', label: 'Entrenar Clasificador', icon: BrainCircuit },
      { id: 'dictionary', label: 'Diccionario', icon: BookOpen },
      { id: 'manual', label: 'Apuntes Manuales', icon: Pin },
    ],
  },
  {
    title: 'Datos',
    items: [
      { id: 'import', label: 'Importar Apuntes', icon: Upload },
      { id: 'settings', label: 'Ajustes', icon: Settings },
    ],
  },
];

const Layout: React.FC<LayoutProps> = ({ currentView, onNavigate, onOpenSearch, children }) => {
  const [isSidebarOpen, setSidebarOpen] = React.useState(false);
  const [isDarkMode, setIsDarkMode] = React.useState(false);
  const { signOut, user } = useAuth();
  const { movimientos } = useFinanceData();

  const manualEntriesCount = useMemo(
    () =>
      movimientos.filter(
        (m) => m.clasificacion_manual || Boolean(m.nota && m.nota.trim())
      ).length,
    [movimientos]
  );

  React.useEffect(() => {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      setIsDarkMode(true);
      document.documentElement.classList.add('dark');
    }
  }, []);

  const toggleTheme = () => {
    setIsDarkMode(!isDarkMode);
    document.documentElement.classList.toggle('dark');
  };

  const renderNavList = (onSelect?: () => void) => (
    <nav className="flex-1 px-2.5 py-3.5 space-y-5 overflow-y-auto">
      {NAV_GROUPS.map((group) => (
        <div key={group.title}>
          <p className="px-2.5 mb-1.5 text-[11px] font-semibold text-zinc-400 dark:text-zinc-500">
            {group.title}
          </p>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const isActive = currentView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onNavigate(item.id);
                    onSelect?.();
                  }}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-colors text-left ${
                    isActive
                      ? 'bg-zinc-300/65 dark:bg-zinc-800 text-zinc-950 dark:text-white font-semibold'
                      : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200/65 dark:hover:bg-zinc-800/50 font-normal'
                  }`}
                >
                  <item.icon
                    strokeWidth={2.1}
                    className="w-[17px] h-[17px] shrink-0 text-[#007AFF] dark:text-[#0A84FF]"
                  />
                  <span className="truncate flex-1">{item.label}</span>
                  {item.id === 'manual' && manualEntriesCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums bg-[#007AFF]/12 text-[#007AFF] dark:text-[#4DA3FF] shrink-0">
                      {manualEntriesCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex h-screen bg-[#f7f8fa] dark:bg-zinc-950 overflow-hidden font-sans">
      {/* Desktop Sidebar (estilo ContabilidadMac) */}
      <aside className="hidden md:flex flex-col w-[228px] bg-[#eceef1] dark:bg-zinc-900 border-r border-zinc-200/90 dark:border-zinc-800 z-30 shrink-0">
        {/* Icono grande centrado como en ContabilidadMac */}
        <div className="px-7 py-5 border-b border-zinc-300/60 dark:border-zinc-800 flex flex-col items-center justify-center bg-[#e7e9ed]/60 dark:bg-zinc-900">
          <img
            src="/app-icon.png"
            alt="FinanzasPro"
            className="w-32 h-32 object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.22)] select-none"
          />
        </div>

        {/* Buscador rápido global (⌘K) */}
        <div className="px-2.5 pt-3">
          <button
            type="button"
            onClick={onOpenSearch}
            className="w-full h-8 px-2.5 rounded-lg bg-white/80 dark:bg-zinc-800/80 hover:bg-white dark:hover:bg-zinc-800 border border-zinc-300/70 dark:border-zinc-700/80 text-zinc-500 dark:text-zinc-400 text-xs flex items-center justify-between gap-2 transition-colors shadow-2xs"
            title="Buscar en todos los apuntes (⌘K / Ctrl+K)"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#0A84FF] shrink-0" />
              <span className="truncate">Buscar apuntes…</span>
            </span>
            <kbd className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-400 shrink-0">
              ⌘K
            </kbd>
          </button>
        </div>

        {renderNavList()}

        <div className="p-3 border-t border-zinc-300/60 dark:border-zinc-800 bg-[#e7e9ed]/50 dark:bg-zinc-900/90 space-y-1">
          {user?.email && (
            <p
              className="px-2.5 pb-1 text-[11px] text-zinc-500 dark:text-zinc-400 truncate"
              title={user.email}
            >
              {user.email}
            </p>
          )}
          <button
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
          >
            <span className="flex items-center gap-2">
              {isDarkMode ? (
                <Sun className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[#007AFF]" />
              )}
              {isDarkMode ? 'Modo claro' : 'Modo oscuro'}
            </span>
          </button>

          <button
            onClick={signOut}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header & Drawer */}
      <div className="flex-1 flex flex-col h-full overflow-hidden relative">
        <header className="md:hidden flex items-center justify-between px-4 py-3 bg-[#eceef1] dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 z-40">
          <div className="flex items-center gap-2.5">
            <img src="/app-icon.png" alt="FinanzasPro" className="w-9 h-9 object-contain" />
            <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-50">
              FinanzasPro
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={onOpenSearch}
              className="p-2 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-lg"
              aria-label="Buscar apuntes"
              title="Buscar apuntes"
            >
              <Search className="w-4 h-4 text-[#007AFF]" />
            </button>
            <button
              onClick={toggleTheme}
              className="p-2 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 rounded-lg"
              aria-label="Cambiar tema"
            >
              {isDarkMode ? (
                <Sun className="w-4 h-4 text-amber-500" />
              ) : (
                <Moon className="w-4 h-4 text-[#007AFF]" />
              )}
            </button>
            <button
              onClick={() => setSidebarOpen(!isSidebarOpen)}
              className="p-2 text-zinc-700 dark:text-zinc-300 bg-zinc-200/70 dark:bg-zinc-800 rounded-lg"
              aria-label="Menú"
            >
              {isSidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {isSidebarOpen && (
          <div
            className="md:hidden fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          >
            <div
              className="absolute top-0 left-0 w-64 h-full bg-[#eceef1] dark:bg-zinc-900 shadow-2xl flex flex-col border-r border-zinc-200 dark:border-zinc-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-zinc-300/60 dark:border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <img src="/app-icon.png" alt="FinanzasPro" className="w-10 h-10 object-contain" />
                  <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-50">
                    FinanzasPro
                  </span>
                </div>
                <button
                  onClick={() => setSidebarOpen(false)}
                  className="p-1.5 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderNavList(() => setSidebarOpen(false))}
              <div className="p-3 border-t border-zinc-300/60 dark:border-zinc-800">
                <button
                  onClick={() => {
                    signOut();
                    setSidebarOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <main className="flex-1 overflow-y-auto px-4 py-6 md:px-8 md:py-7 bg-transparent relative scroll-smooth">
          <div
            className={`mx-auto transition-all duration-200 ${
              currentView === 'analysis' ? 'w-full max-w-[1800px]' : 'max-w-6xl'
            }`}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};

export default Layout;
