import React, { useState, useEffect, useCallback } from 'react';
import { isDemoMode } from './services/supabase';
import { fetchAlumni, createAlumnus, updateAlumnus, deleteAlumnus, checkEmailExists } from './services/alumni';
import { logoutAdmin } from './services/adminAuth';
import { useAlumniData } from './hooks/useAlumniData';
import { useAlumniFilters, useAlumniStats } from './hooks/useFilters';
import { downloadCSV } from './utils/formatters';

import SplashScreen from './components/SplashScreen';
import Header from './components/Header';
import ImageBackground from './components/ImageBackground';
import ToastContainer from './components/ToastContainer';
import ConfirmDialog from './components/ConfirmDialog';
import ViewAlumnusModal from './components/ViewAlumnusModal';
import EditAlumnusModal from './components/EditAlumnusModal';
import TermsModal from './components/TermsModal';
import FloatingActions from './components/FloatingActions';
import PublicRegistrationForm from './views/PublicRegistrationForm';
import AdminPortal from './views/AdminPortal';
import AdminLogin from './views/AdminLogin';
import PaymentsView from './views/PaymentsView';
import PaymentReturnView from './views/PaymentReturnView';
import CommunityView from './views/CommunityView';

export default function App() {
  const [adminUser, setAdminUser] = useState(null);
  const { alumniList, setAlumniList, loading } = useAlumniData(adminUser?.email);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashMessage, setSplashMessage] = useState('Initializing School Portal...');
  const [toasts, setToasts] = useState([]);
  
  const [viewingAlumnus, setViewingAlumnus] = useState(null);
  const [editingAlumnus, setEditingAlumnus] = useState(null);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);

  const [activeView, setActiveView] = useState('public');
  const [isPaymentReturn, setIsPaymentReturn] = useState(false);
  const [formResetKey, setFormResetKey] = useState(0);
  const [lastRegisteredAlumnus, setLastRegisteredAlumnus] = useState(null);

  useEffect(() => {
    const path = window.location.pathname;
    if (path === '/payment-return') {
      setIsPaymentReturn(true);
    } else {
      setIsPaymentReturn(false);
    }
    // Deep-link support: /?view=community|payments|admin opens that view.
    const requested = new URLSearchParams(window.location.search).get('view');
    if (['community', 'payments', 'admin', 'public'].includes(requested)) {
      setActiveView(requested);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 1200);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const safety = setTimeout(() => {
      setShowSplash(false);
    }, 5000);
    return () => clearTimeout(safety);
  }, []);

  const stats = useAlumniStats(alumniList);

  // Stable, so showing a toast does not reload the feed and lose a draft.
  const addToast = useCallback((message, type = 'info') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  }, []);

  const triggerSplashTransition = (message, targetView, callback = null) => {
    setSplashMessage(message);
    setShowSplash(true);
    setTimeout(() => {
      if (targetView) setActiveView(targetView);
      if (callback) callback();
      setTimeout(() => {
        setShowSplash(false);
      }, 700);
    }, 800);
  };

  const handleSwitchView = (viewName) => {
    if (viewName === activeView) return;
    setMobileMenuOpen(false);
    const msg = viewName === 'admin'
      ? 'Loading Admin Secure Portal...'
      : viewName === 'payments'
        ? 'Loading Payment Portal...'
        : viewName === 'community'
          ? 'Entering the Alumni Community...'
          : 'Loading Public Registration Form...';
    triggerSplashTransition(msg, viewName);
  };

  const handlePublicSubmit = async (action) => {
    if (action.type === 'error') {
      addToast(action.message, 'error');
    } else if (action.type === 'showTerms') {
      setShowTermsModal(true);
    } else if (action.type === 'submit') {
      const record = action.data;
      try {
        // Refuse duplicate registrations for the same email address.
        const alreadyExists = await checkEmailExists(record.email);
        if (alreadyExists) {
          addToast(`This email address is already registered. Please sign in or contact support.`, 'error');
          return;
        }

        const saved = await createAlumnus(record);
        setAlumniList(prev => [saved, ...prev]);

        const savedRecord = saved || record;
        try {
          const { sendWelcomeEmail, sendMembershipInvitation, sendAdminNotification } = await import('./services/email.js');
          sendWelcomeEmail(savedRecord);
          sendMembershipInvitation(savedRecord);
          sendAdminNotification(savedRecord, adminUser?.email || 'admin@sht.ac.zw');
        } catch {
          // email service optional
        }

        addToast(`Thank you ${savedRecord.fullName}! You have successfully registered.`, 'success');

        // Clear the form and send the user to the membership payment page.
        setLastRegisteredAlumnus(savedRecord);
        setFormResetKey(k => k + 1);
        setTimeout(() => handleSwitchView('payments'), 1500);
      } catch (err) {
        console.error("Submission error:", err);
        const detail = err?.message ? ` (${err.message})` : '';
        addToast(`Could not save your registration. Please try again.${detail}`, 'error');
      }
    }
  };

  const handleAdminLogin = (action) => {
    if (action.type === 'error') {
      addToast(action.message, 'error');
    } else if (action.type === 'login') {
      triggerSplashTransition(`Welcome ${action.admin.name}! Authenticating...`, 'admin', () => {
        setAdminUser(action.admin);
        addToast(`Authenticated as ${action.admin.name}`, 'success');
      });
    }
  };

  const handleAdminLogout = () => {
    logoutAdmin();
    triggerSplashTransition('Logging out from Admin Portal...', 'public', () => {
      setAdminUser(null);
      addToast('Successfully logged out of Admin Portal.', 'info');
    });
  };

  const handleSaveAlumnus = async (data) => {
    try {
      // An id that already exists in the database means this is an update.
      const existingId = data.id && !data.id.startsWith('local-') && !data.id.startsWith('seed-')
        ? data.id
        : null;

      if (existingId) {
        const updated = await updateAlumnus(existingId, {
          fullName: data.fullName,
          email: data.email,
          whatsapp: data.whatsapp,
          program: data.program,
          year: data.year,
          employment: data.employment || 'N/A',
          location: data.location || 'N/A'
        });
        setAlumniList(prev => prev.map(a => a.id === existingId ? (updated || { ...a, ...data }) : a));
        addToast('Record updated in database!', 'success');
      } else {
        const saved = await createAlumnus({
          fullName: data.fullName,
          email: data.email,
          whatsapp: data.whatsapp,
          program: data.program,
          year: data.year,
          employment: data.employment || 'N/A',
          location: data.location || 'N/A',
          termsAccepted: true,
          createdAt: new Date().toISOString().split('T')[0]
        });
        setAlumniList(prev => [saved, ...prev.filter(a => a.id !== saved?.id)]);
        addToast('New alumnus added!', 'success');
      }
      setEditingAlumnus(null);
    } catch (e) {
      console.error(e);
      const detail = e?.message ? ` (${e.message})` : '';
      addToast(`Failed to save record.${detail}`, 'error');
    }
  };

  const handleDeleteAlumnus = async (id) => {
    const alumnus = alumniList.find(a => a.id === id);
    try {
      await deleteAlumnus(id);
      setAlumniList(prev => prev.filter(a => a.id !== id));
      try {
        const { sendDeletionConfirmation } = await import('./services/email.js');
        sendDeletionConfirmation(alumnus, adminUser?.email || 'admin@sht.ac.zw');
      } catch {
        // email service optional
      }
      addToast('Alumni record deleted.', 'info');
    } catch (err) {
      console.error(err);
      const detail = err?.message ? ` (${err.message})` : '';
      addToast(`Failed to delete record.${detail}`, 'error');
    }
    setDeleteConfirmId(null);
  };

  const handleExportCSV = () => {
    if (alumniList.length === 0) {
      addToast('No alumni records available to export.', 'error');
      return;
    }
    const success = downloadCSV(alumniList);
    if (success) {
      addToast('CSV file downloaded successfully!', 'success');
    } else {
      addToast('Failed to export CSV.', 'error');
    }
  };

  return (
    <div className="min-h-screen text-slate-100 font-sans antialiased flex flex-col selection:bg-yellow-400 selection:text-purple-950">
      
      {showSplash && <SplashScreen message={splashMessage} />}
      <ImageBackground />
      <ToastContainer toasts={toasts} />

      <ConfirmDialog 
        isOpen={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        onConfirm={() => handleDeleteAlumnus(deleteConfirmId)}
        title="Delete Alumni Record"
        message="Are you sure you want to delete this alumni record? This action cannot be undone."
        confirmText="Delete"
      />

      <Header 
        activeView={activeView}
        onSwitchView={handleSwitchView}
        alumniCount={adminUser ? alumniList.length : null}
        adminUser={adminUser}
        onLogout={handleAdminLogout}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
      />

      <main className="flex-1 flex flex-col">
        {isPaymentReturn && <PaymentReturnView addToast={addToast} />}
        
        {!isPaymentReturn && activeView === 'public' && (
          <PublicRegistrationForm
            onSubmit={handlePublicSubmit}
            showSplash={showSplash}
            setShowSplash={setShowSplash}
            setSplashMessage={setSplashMessage}
            resetKey={formResetKey}
          />
        )}

        {!isPaymentReturn && activeView === 'payments' && (
          <PaymentsView addToast={addToast} registeredAlumnus={lastRegisteredAlumnus} />
        )}

        {!isPaymentReturn && activeView === 'community' && (
          <CommunityView addToast={addToast} onNavigate={handleSwitchView} />
        )}

        {!isPaymentReturn && activeView === 'admin' && (
          !adminUser ? (
            <AdminLogin onLogin={handleAdminLogin} />
          ) : (
            <AdminPortal
              adminUser={adminUser}
              alumniList={alumniList}
              onLogout={handleAdminLogout}
              onDeleteAlumnus={(id) => setDeleteConfirmId(id)}
              onEditAlumnus={(a) => setEditingAlumnus(a)}
              onAddAlumnus={() => setEditingAlumnus({})}
              onViewAlumnus={(a) => setViewingAlumnus(a)}
              onExportCSV={handleExportCSV}
              addToast={addToast}
            />
          )
        )}
      </main>

      <ViewAlumnusModal 
        alumnus={viewingAlumnus} 
        onClose={() => setViewingAlumnus(null)} 
      />

      <EditAlumnusModal 
        alumnus={editingAlumnus} 
        onClose={() => setEditingAlumnus(null)}
        onSave={handleSaveAlumnus}
      />

      <TermsModal 
        isOpen={showTermsModal} 
        onClose={() => setShowTermsModal(false)} 
      />

      <footer className="bg-purple-950/70 border-t border-purple-900/60 py-4 px-4 text-center text-xs text-purple-400 backdrop-blur-lg">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-2">
          <p>&copy; 2026 School of Hospitality and Tourism Alumni. All rights reserved.</p>
          <div className="flex items-center gap-4 text-[11px]">
            <button onClick={() => setShowTermsModal(true)} className="hover:text-yellow-400 underline">Privacy Policy</button>
            <span>&bull;</span>
            <button onClick={() => handleSwitchView('community')} className="hover:text-yellow-400 underline">Alumni Community</button>
            <span>&bull;</span>
            <button onClick={() => handleSwitchView('admin')} className="hover:text-yellow-400 underline">Admin Portal</button>
          </div>
        </div>
      </footer>

      {!isPaymentReturn && (
        <FloatingActions onNavigate={(view) => handleSwitchView(view)} />
      )}

    </div>
  );
}
