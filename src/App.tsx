import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ConfirmDialog, ToastContainer } from './components/ConfirmDialog';
import { SignedOutLanding } from './components/SignedOutLanding';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { CustomersPage } from './pages/CustomersPage';
import { NewCustomerPage } from './pages/NewCustomerPage';
import { ScanBillPage } from './pages/ScanBillPage';
import { MonthlyBillsPage } from './pages/MonthlyBillsPage';
import { BackupSyncPage } from './pages/BackupSyncPage';
import { SettingsPage } from './pages/SettingsPage';

const AppContent: React.FC = () => {
  const { activePage, isCheckingAuth, needsAuth } = useApp();

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center space-y-3">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-700" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            পল্লী বাজার বিল সেবা লোড হচ্ছে...
          </p>
        </div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <>
        <SignedOutLanding />
        <ConfirmDialog />
        <ToastContainer />
      </>
    );
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'customers':
        return <CustomersPage />;
      case 'new-customer':
        return <NewCustomerPage />;
      case 'scan-bill':
        return <ScanBillPage />;
      case 'monthly-bills':
        return <MonthlyBillsPage />;
      case 'backup-sync':
        return <BackupSyncPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <>
      <Layout>{renderPage()}</Layout>
      <ConfirmDialog />
      <ToastContainer />
    </>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
