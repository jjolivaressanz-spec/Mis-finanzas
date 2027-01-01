import {
  PieChart,
  BrainCircuit,
  Menu,
  X,
  Sun,
  Moon,
  Table2,
  BookOpen,
  Wallet,
  Upload,
  LogOut,
  BarChart3,
  Settings,
} from 'lucide-react';
import React from 'react';
import { ViewState } from '../types';
import { useAuth } from '../contexts/AuthContext';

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
  children: React.ReactNode;
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Dashboards',
    items: [
      { id: 'dashboard', label: 'Análisis Mensual', icon: PieChart },
      { id: 'accounts', label: 'Estado de Cuentas', icon: Wallet },
      { id: 'analysis', label: 'Análisis Anual', icon: Table2 },
      { id: 'evolution', label: 'Estudios de Evolución', icon: BarChart3 },
    ],
  },
  {
    title: 'Clasificación',
    items: [
      { id: 'training', label: 'Entrenar Clasificador', icon: BrainCircuit },
      { id: 'dictionary', label: 'Diccionario', icon: BookOpen },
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

const Layout: React.FC<LayoutProps> = ({ currentView, onNavigate, children }) => {
  const [isSidebarOpen, setSidebarOpen] = React.useState(false);
  const [isDarkMode, setIsDarkMode] = React.useState(false);
  const { signOut, user } = useAuth();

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
    <nav className="flex-1 px-3 py-4 space-y-6 overflow-y-auto">
      {NAV_GROUPS.map((group) => (
        <div key={group.title}>
          <p className="px-2.5 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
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
                      ? 'bg-zinc-200/75 dark:bg-zinc-800 text-zinc-950 dark:text-zinc-50 font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-100 font-medium'
                  }`}
                >
                  <item.icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive
                        ? 'text-zinc-900 dark:text-zinc-100'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex h-screen bg-zinc-50 dark:bg-zinc-950 overflow-hidden font-sans">
      {/* Desktop Sidebar (macOS / Mercury minimal) */}
      <aside className="hidden md:flex flex-col w-60 bg-white dark:bg-zinc-900/95 border-r border-zinc-200/80 dark:border-zinc-800/90 z-30 shrink-0">
        <div className="px-4 py-4 border-b border-zinc-200/70 dark:border-zinc-800/80 flex items-center gap-3">
          <img
            src="/logo.png"
            alt="FinanzasPro"
            className="w-9 h-9 object-contain rounded-xl ring-1 ring-zinc-200/80 dark:ring-zinc-700/80 bg-zinc-50 dark:bg-zinc-800 p-0.5"
          />
          <div className="min-w-0">
            <span className="block text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 leading-tight truncate">
              FinanzasPro
            </span>
            <span className="block text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
              {user?.email ?? 'Contabilidad personal'}
            </span>
          </div>
        </div>

        {renderNavList()}

        <div className="p-3 border-t border-zinc-200/70 dark:border-zinc-800/80 space-y-1">
          <button
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          >
            <span className="flex items-center gap-2.5">
              {isDarkMode ? (
                <Sun className="w-4 h-4 text-zinc-400" />
              ) : (
                <Moon className="w-4 h-4 text-zinc-400" />
              )}
              {isDarkMode ? 'Modo claro' : 'Modo oscuro'}
            </span>
            <span className="text-[10px] text-zinc-400 uppercase tracking-wider">
              {isDarkMode ? 'On' : 'Off'}
            </span>
          </button>

          <button
            onClick={signOut}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header & Drawer */}
      <div className="flex-1 flex flex-col h-full overflow-hidden relative">
        <header className="md:hidden flex items-center justify-between px-4 py-3 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 z-40">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="FinanzasPro" className="w-8 h-8 object-contain rounded-lg" />
            <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-50">
              FinanzasPro
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={toggleTheme}
              className="p-2 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg"
              aria-label="Cambiar tema"
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setSidebarOpen(!isSidebarOpen)}
              className="p-2 text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 rounded-lg"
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
              className="absolute top-0 left-0 w-64 h-full bg-white dark:bg-zinc-900 shadow-2xl flex flex-col border-r border-zinc-200 dark:border-zinc-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-50">
                  Navegación
                </span>
                <button
                  onClick={() => setSidebarOpen(false)}
                  className="p-1.5 text-zinc-400 hover:text-zinc-600 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderNavList(() => setSidebarOpen(false))}
              <div className="p-3 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  onClick={() => {
                    signOut();
                    setSidebarOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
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
