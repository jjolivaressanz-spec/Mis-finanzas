import React, { Suspense, lazy, useEffect, useState } from 'react';
import Layout from './components/Layout';
import Dashboard from './components/Dashboard';
import Training from './components/Training';
import AnnualAnalysis from './components/AnnualAnalysis';
import EvolutionStudies from './components/EvolutionStudies';
import DictionaryManager from './components/DictionaryManager';
import ManualEntries from './components/ManualEntries';
import Accounts from './components/Accounts';
import SettingsView from './components/SettingsView';
import MovementDrawer, { MovementDrawerFilter } from './components/MovementDrawer';
import { ViewState, FilterState, Toast } from './types';
import { XCircle, CheckCircle2, Info, X, Loader2 } from 'lucide-react';
import { useAuth } from './contexts/AuthContext';
import Auth from './components/Auth';

// Carga diferida de ImportDashboard (incluye la librería SheetJS/xlsx)
const ImportDashboard = lazy(() => import('./components/ImportDashboard'));

const App: React.FC = () => {
  const { user } = useAuth();

  const [currentView, setCurrentView] = useState<ViewState>('dashboard');

  const [dashboardFilter, setDashboardFilter] = useState<FilterState>({
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
  });
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [drawerFilter, setDrawerFilter] = useState<MovementDrawerFilter | null>(null);

  const [toasts, setToasts] = useState<Toast[]>([]);

  const openGlobalSearch = () => {
    setDrawerFilter({
      mode: 'search',
      title: 'Buscador de movimientos',
      subtitle: 'Busca en todo tu histórico por comercio, concepto, categoría o importe.',
      accountId: selectedAccountId,
    });
  };

  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openGlobalSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, selectedAccountId]);

  const addToast = (message: string, type: Toast['type']) => {
    const id = Math.random().toString(36).substring(7);
    setToasts((prev) => [...prev, { id, message, type }]);

    setTimeout(() => {
      removeToast(id);
    }, 4500);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const renderView = () => {
    switch (currentView) {
      case 'dashboard':
        return (
          <Dashboard
            filter={dashboardFilter}
            setFilter={setDashboardFilter}
            selectedAccountId={selectedAccountId}
            onAccountChange={setSelectedAccountId}
            onInspectMovements={setDrawerFilter}
            onError={(msg) => addToast(msg, 'error')}
          />
        );
      case 'accounts':
        return (
          <Accounts
            onError={(msg) => addToast(msg, 'error')}
            onNotify={addToast}
          />
        );
      case 'analysis':
        return (
          <AnnualAnalysis
            selectedAccountId={selectedAccountId}
            onAccountChange={setSelectedAccountId}
            onInspectMovements={setDrawerFilter}
            onError={(msg) => addToast(msg, 'error')}
          />
        );
      case 'evolution':
        return (
          <EvolutionStudies
            selectedAccountId={selectedAccountId}
            onAccountChange={setSelectedAccountId}
            onError={(msg) => addToast(msg, 'error')}
          />
        );
      case 'training':
        return <Training onNotify={addToast} />;
      case 'dictionary':
        return <DictionaryManager onNotify={addToast} />;
      case 'manual':
        return <ManualEntries onNotify={addToast} />;
      case 'import':
        return (
          <Suspense
            fallback={
              <div className="flex items-center justify-center p-16 text-zinc-400 gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin" />
                Cargando importador…
              </div>
            }
          >
            <ImportDashboard onNotify={addToast} />
          </Suspense>
        );
      case 'settings':
        return <SettingsView onNotify={addToast} />;
      default:
        return null;
    }
  };

  if (!user) {
    return <Auth />;
  }

  return (
    <>
      <Layout
        currentView={currentView}
        onNavigate={setCurrentView}
        onOpenSearch={openGlobalSearch}
      >
        {renderView()}
      </Layout>

      <MovementDrawer
        filter={drawerFilter}
        onClose={() => setDrawerFilter(null)}
        onNotify={addToast}
      />

      {/* Minimal Floating Toasts */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 min-w-[300px] max-w-md"
          >
            {toast.type === 'error' && (
              <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
            )}
            {toast.type === 'success' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            )}
            {toast.type === 'info' && (
              <Info className="w-4 h-4 text-blue-500 shrink-0" />
            )}
            <span className="text-xs font-medium leading-snug">{toast.message}</span>
            <button
              onClick={() => removeToast(toast.id)}
              className="ml-auto text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </>
  );
};

export default App;
