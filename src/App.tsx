import { useEffect, useState } from 'react';
import { NavSection } from './types';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WarehouseProvider, useWarehouse } from './context/WarehouseContext';
import { Layout } from './components/Layout';
import { OverviewView } from './components/OverviewView';
import { OrdersView } from './components/OrdersView';
import { StorePortalView } from './components/StorePortalView';
import { InventoryView } from './components/InventoryView';
import { WhatsAppAlertsView } from './components/WhatsAppAlertsView';
import { ErasedHistoryView } from './components/ErasedHistoryView';
import { SettingsView } from './components/SettingsView';
import { OrderDetailDrawer } from './components/OrderDetailDrawer';
import { AdminLoginPanel } from './components/AdminLoginPanel';
import { LoadingScreen } from './components/LoadingScreen';
import { ToastContainer } from './components/ToastContainer';

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Overview',
  orders: 'Orders & Fulfillment',
  portal: 'Store Order Portal',
  inventory: 'Inventory (XLS / CSV)',
  alerts: 'WhatsApp Alerts & Notify Store Status',
  erased: 'History Erased',
  settings: 'Settings',
};

function AppShell() {
  const [activeSection, setActiveSection] = useState<NavSection>('portal');
  const [pendingAdminSection, setPendingAdminSection] = useState<NavSection | null>(null);
  const [alertsTab, setAlertsTab] = useState<'queue' | 'broadcast'>('queue');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const { isAdmin, logout } = useAuth();
  const { orders, notify } = useWarehouse();

  const isAdminOnlySection = (section: NavSection) => section !== 'portal';

  const selectedOrder =
    isAdmin && selectedOrderId
      ? orders.find((o) => o.id === selectedOrderId) || null
      : null;

  const handleNavigate = (section: NavSection) => {
    if (section === 'alerts') setAlertsTab('queue');
    if (isAdminOnlySection(section) && !isAdmin) {
      setPendingAdminSection(section);
      setActiveSection(section);
      setSelectedOrderId(null);
      return;
    }
    setPendingAdminSection(null);
    setActiveSection(section);
  };

  const handleSignOut = async () => {
    setSelectedOrderId(null);
    setPendingAdminSection(null);
    setActiveSection('portal');
    await logout();
    notify('Admin signed out', 'Admin menus and order details are now locked.', 'info');
  };

  const showAdminGate = isAdminOnlySection(activeSection) && !isAdmin;

  return (
    <Layout
      activeSection={activeSection}
      onNavigate={handleNavigate}
      onAdminSignOut={() => void handleSignOut()}
    >
      <div
        key={showAdminGate ? `gate-${activeSection}` : activeSection}
        className="animate-view-enter"
      >
        {showAdminGate ? (
          <AdminLoginPanel
            sectionLabel={SECTION_LABELS[pendingAdminSection || activeSection]}
            onBackToPortal={() => {
              setPendingAdminSection(null);
              setActiveSection('portal');
            }}
            onAuthenticated={() => {
              const target = pendingAdminSection || activeSection;
              setPendingAdminSection(null);
              setActiveSection(target === 'portal' ? 'overview' : target);
              notify('Admin unlocked', 'Full warehouse access enabled.', 'success');
            }}
          />
        ) : (
          <>
            {activeSection === 'overview' && isAdmin && (
              <OverviewView
                onNavigate={handleNavigate}
                onSelectOrder={(id) => setSelectedOrderId(id)}
              />
            )}
            {activeSection === 'orders' && isAdmin && (
              <OrdersView onSelectOrder={(id) => setSelectedOrderId(id)} />
            )}
            {activeSection === 'portal' && (
              <StorePortalView
                onSelectOrder={(id) => {
                  if (isAdmin) setSelectedOrderId(id);
                }}
              />
            )}
            {activeSection === 'inventory' && isAdmin && (
              <InventoryView
                onNotifyStores={() => {
                  setAlertsTab('broadcast');
                  setActiveSection('alerts');
                }}
              />
            )}
            {activeSection === 'alerts' && isAdmin && (
              <WhatsAppAlertsView
                key={alertsTab}
                initialTab={alertsTab}
                onNavigate={handleNavigate}
              />
            )}
            {activeSection === 'erased' && isAdmin && <ErasedHistoryView />}
            {activeSection === 'settings' && isAdmin && (
              <SettingsView onAdminSignOut={() => void handleSignOut()} />
            )}
          </>
        )}
      </div>

      {isAdmin && selectedOrder && (
        <OrderDetailDrawer
          key={selectedOrder.id}
          order={selectedOrder}
          onClose={() => setSelectedOrderId(null)}
          readOnly={activeSection === 'portal'}
        />
      )}
      <ToastContainer />
    </Layout>
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, 1000);
    const unmountTimer = window.setTimeout(() => {
      setShowSplash(false);
    }, 1300);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(unmountTimer);
    };
  }, []);

  return (
    <AuthProvider>
      <WarehouseProvider>
        <AppShell />
        {showSplash && <LoadingScreen fadingOut={fadingOut} />}
      </WarehouseProvider>
    </AuthProvider>
  );
}
