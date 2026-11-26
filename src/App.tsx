import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from './api';
import { AppShell, NavTab } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import {
  AdminDashboard,
  StudentDashboard,
  TeacherDashboard,
  TechnicianDashboard,
} from './components/Dashboards';
import { FloatingAiAssistant } from './components/FloatingAiAssistant';
import { ReportIssueForm } from './components/ReportIssueForm';
import { SearchFilterView } from './components/SearchFilterView';
import { formatShortDate, PriorityLabel, StatusLabel } from './components/StatusText';
import { TicketDetailView } from './components/TicketDetailView';
import { WelcomeScreen } from './components/WelcomeScreen';
import { DashboardPreferences, NotificationItem, Ticket, User, UserRole } from './types';

export default function App() {
  const [stage, setStage] = useState<'welcome' | 'auth' | 'app'>('welcome');
  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [user, setUser] = useState<User | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState<Ticket | null>(null);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [preferences, setPreferences] = useState<DashboardPreferences>({
    sidebarCollapsed: false,
    widgetOrder: [],
    hiddenWidgets: [],
  });

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    try {
      const [tRes, nRes, pRes] = await Promise.all([
        apiFetch<{ tickets: Ticket[] }>('/api/tickets?includeDrafts=true'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/notifications'),
        apiFetch<DashboardPreferences>('/api/preferences'),
      ]);
      setTickets(tRes.tickets || []);
      setNotifications(nRes.notifications || []);
      setPreferences(pRes);
    } catch {
      // handled gracefully
    }
  }, [user]);

  useEffect(() => {
    if (stage === 'app' && user) {
      loadWorkspaceData();
    }
  }, [stage, user, loadWorkspaceData]);

  const handleSavePreferences = async (next: DashboardPreferences) => {
    setPreferences(next);
    try {
      await apiFetch('/api/preferences', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
    } catch {
      // ignore non-fatal preference error
    }
  };

  const handleAuthenticated = (authedUser: User, token: string) => {
    setAuthToken(token);
    setUser(authedUser);
    setActiveTab('dashboard');
    setSelectedTicketId(null);
    setEditingDraft(null);
    setStage('app');
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setTickets([]);
    setNotifications([]);
    setSelectedTicketId(null);
    setStage('welcome');
  };

  const handleOpenTicket = (ticketId: number) => {
    setSelectedTicketId(ticketId);
  };

  const handleMarkNotificationRead = async (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' }).catch(() => {});
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    await apiFetch('/api/notifications/read-all', { method: 'POST' }).catch(() => {});
  };

  if (stage === 'welcome') {
    return (
      <WelcomeScreen
        onSelectRole={(role) => {
          setSelectedRole(role);
          setStage('auth');
        }}
      />
    );
  }

  if (stage === 'auth' || !user) {
    return (
      <AuthScreen
        role={selectedRole}
        onBackToWelcome={() => setStage('welcome')}
        onChangeRole={(r) => setSelectedRole(r)}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const renderMainContent = () => {
    if (selectedTicketId !== null) {
      return (
        <TicketDetailView
          ticketId={selectedTicketId}
          user={user}
          onBack={() => {
            setSelectedTicketId(null);
            loadWorkspaceData();
          }}
          onUpdated={loadWorkspaceData}
        />
      );
    }

    if (activeTab === 'report') {
      return (
        <ReportIssueForm
          user={user}
          draftTicket={editingDraft}
          onSuccessTrackTicket={(id) => {
            setEditingDraft(null);
            loadWorkspaceData();
            setSelectedTicketId(id);
          }}
          onCancel={() => {
            setEditingDraft(null);
            setActiveTab('dashboard');
          }}
        />
      );
    }

    if (activeTab === 'search') {
      return (
        <SearchFilterView
          user={user}
          initialQuery={globalSearchQuery}
          onSelectTicket={(id) => setSelectedTicketId(id)}
        />
      );
    }

    if (activeTab === 'tickets') {
      const visible = tickets.filter((t) => !t.is_draft);
      return (
        <div className="max-w-6xl mx-auto space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#17243A]">
                {user.role === 'admin'
                  ? 'All Campus Tickets'
                  : user.role === 'technician'
                  ? 'Assigned Tickets'
                  : 'My Reported Tickets'}
              </h1>
              <p className="mt-1 text-xs text-[#7893AC] tabular-nums">
                {visible.length} ticket(s) accessible under your role permissions
              </p>
            </div>
            {(user.role === 'student' || user.role === 'teacher') && (
              <button
                type="button"
                onClick={() => {
                  setEditingDraft(null);
                  setActiveTab('report');
                }}
                className="px-4 py-2 rounded-lg bg-[#17243A] text-white text-xs font-semibold hover:bg-[#223554]"
              >
                Report Issue
              </button>
            )}
          </div>

          <div className="bg-white border border-[#DCE5EA] rounded-xl overflow-hidden">
            {visible.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#7893AC]">No tickets found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE5EA] bg-[#F7F8FA] text-[11px] font-semibold uppercase tracking-wider text-[#7893AC]">
                      <th className="py-2.5 px-4">Ticket ID</th>
                      <th className="py-2.5 px-4">Title</th>
                      <th className="py-2.5 px-4">Location</th>
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4">Priority</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE5EA] text-xs">
                    {visible.map((t) => (
                      <tr
                        key={t.id}
                        onClick={() => setSelectedTicketId(t.id)}
                        className="hover:bg-[#F7F8FA] cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono-tabular font-semibold text-[#17243A] whitespace-nowrap">
                          {t.ticket_code}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#17243A] max-w-xs truncate">
                          {t.title}
                        </td>
                        <td className="py-3 px-4 text-[#52657D] whitespace-nowrap">
                          {t.building} · {t.room_lab}
                        </td>
                        <td className="py-3 px-4 text-[#52657D] whitespace-nowrap">{t.category}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <PriorityLabel priority={t.priority} />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <StatusLabel status={t.status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#7893AC] whitespace-nowrap">
                          {formatShortDate(t.updated_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      );
    }

    const commonProps = {
      user,
      tickets,
      notifications,
      preferences,
      onSavePreferences: handleSavePreferences,
      onSelectTicket: handleOpenTicket,
      onReportNew: (draft?: Ticket | null) => {
        setEditingDraft(draft || null);
        setActiveTab('report');
      },
      onRefresh: loadWorkspaceData,
    };

    if (user.role === 'student') return <StudentDashboard {...commonProps} />;
    if (user.role === 'teacher') return <TeacherDashboard {...commonProps} />;
    if (user.role === 'technician') return <TechnicianDashboard {...commonProps} />;
    return (
      <AdminDashboard
        {...commonProps}
        activeSection={
          activeTab === 'analytics'
            ? 'analytics'
            : activeTab === 'technicians'
            ? 'technicians'
            : 'overview'
        }
      />
    );
  };

  return (
    <AppShell
      user={user}
      activeTab={activeTab}
      onSelectTab={(tab) => {
        setSelectedTicketId(null);
        setEditingDraft(null);
        setActiveTab(tab);
      }}
      sidebarCollapsed={preferences.sidebarCollapsed}
      onToggleSidebar={() =>
        handleSavePreferences({
          ...preferences,
          sidebarCollapsed: !preferences.sidebarCollapsed,
        })
      }
      notifications={notifications}
      onMarkNotificationRead={handleMarkNotificationRead}
      onMarkAllNotificationsRead={handleMarkAllRead}
      onOpenTicket={(id) => setSelectedTicketId(id)}
      onGlobalSearch={(q) => {
        setSelectedTicketId(null);
        setGlobalSearchQuery(q);
        setActiveTab('search');
      }}
      onSignOut={handleSignOut}
    >
      {renderMainContent()}
      <FloatingAiAssistant user={user} />
    </AppShell>
  );
}
