import React, { useEffect, useState } from 'react';
import {
  PlusCircle,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Sliders,
  AlertTriangle,
  Wrench,
  CheckCircle2,
  UserPlus,
  Building2,
  TrendingUp,
  Bell,
  FileEdit,
  ArrowRight,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  AnalyticsData,
  DashboardPreferences,
  NotificationItem,
  TechnicianSummary,
  Ticket,
  User,
} from '../types';
import { formatShortDate, PriorityLabel, StatusLabel } from './StatusText';

interface DashboardBaseProps {
  user: User;
  tickets: Ticket[];
  notifications: NotificationItem[];
  preferences: DashboardPreferences;
  onSavePreferences: (prefs: DashboardPreferences) => void;
  onSelectTicket: (ticketId: number) => void;
  onReportNew: (draft?: Ticket | null) => void;
  onRefresh: () => void;
}

interface WidgetDef {
  id: string;
  label: string;
  render: () => React.ReactNode;
}

const useWidgetManager = (
  defaultIds: string[],
  preferences: DashboardPreferences,
  onSavePreferences: (prefs: DashboardPreferences) => void
) => {
  const [customizing, setCustomizing] = useState(false);

  const orderedIds = (() => {
    const saved = preferences.widgetOrder.filter((id) => defaultIds.includes(id));
    const remaining = defaultIds.filter((id) => !saved.includes(id));
    return [...saved, ...remaining];
  })();

  const moveWidget = (id: string, dir: -1 | 1) => {
    const idx = orderedIds.indexOf(id);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= orderedIds.length) return;
    const copy = [...orderedIds];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    onSavePreferences({ ...preferences, widgetOrder: copy });
  };

  const toggleHide = (id: string) => {
    const isHidden = preferences.hiddenWidgets.includes(id);
    const nextHidden = isHidden
      ? preferences.hiddenWidgets.filter((x) => x !== id)
      : [...preferences.hiddenWidgets, id];
    onSavePreferences({ ...preferences, hiddenWidgets: nextHidden });
  };

  return { customizing, setCustomizing, orderedIds, moveWidget, toggleHide };
};

const CustomizeToolbar: React.FC<{
  customizing: boolean;
  setCustomizing: (v: boolean) => void;
  orderedIds: string[];
  widgetLabels: Record<string, string>;
  hiddenWidgets: string[];
  moveWidget: (id: string, dir: -1 | 1) => void;
  toggleHide: (id: string) => void;
}> = ({
  customizing,
  setCustomizing,
  orderedIds,
  widgetLabels,
  hiddenWidgets,
  moveWidget,
  toggleHide,
}) => (
  <div>
    <button
      type="button"
      onClick={() => setCustomizing(!customizing)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
        customizing
          ? 'bg-[#17243A] text-white border-[#17243A]'
          : 'bg-white text-[#17243A] border-[#DCE5EA] hover:border-[#7893AC]'
      }`}
    >
      <Sliders className="w-3.5 h-3.5" />
      <span>{customizing ? 'Done Customizing' : 'Customize Widgets'}</span>
    </button>

    {customizing && (
      <div className="mt-3 p-4 rounded-xl bg-white border border-[#DCE5EA]">
        <div className="text-xs font-semibold text-[#17243A] mb-2.5">
          Rearrange or Show/Hide Dashboard Widgets (saved to your profile)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {orderedIds.map((id, idx) => {
            const hidden = hiddenWidgets.includes(id);
            return (
              <div
                key={id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
              >
                <span className={`truncate font-medium ${hidden ? 'text-[#7893AC] line-through' : 'text-[#17243A]'}`}>
                  {widgetLabels[id] || id}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveWidget(id, -1)}
                    aria-label="Move up"
                    className="p-1 text-[#52657D] hover:text-[#17243A] disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === orderedIds.length - 1}
                    onClick={() => moveWidget(id, 1)}
                    aria-label="Move down"
                    className="p-1 text-[#52657D] hover:text-[#17243A] disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleHide(id)}
                    aria-label={hidden ? 'Show widget' : 'Hide widget'}
                    className="p-1 text-[#52657D] hover:text-[#17243A]"
                  >
                    {hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    )}
  </div>
);

const KpiCard: React.FC<{ label: string; value: number | string; sub?: string }> = ({
  label,
  value,
  sub,
}) => (
  <div className="bg-white border border-[#DCE5EA] rounded-xl p-4 sm:p-5">
    <div className="text-xs font-medium text-[#7893AC]">{label}</div>
    <div className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#17243A] tabular-nums">
      {value}
    </div>
    {sub && <div className="mt-1 text-[11px] text-[#52657D]">{sub}</div>}
  </div>
);

/* ============================================================================
   1. STUDENT DASHBOARD
============================================================================ */
export const StudentDashboard: React.FC<DashboardBaseProps> = ({
  user,
  tickets,
  notifications,
  preferences,
  onSavePreferences,
  onSelectTicket,
  onReportNew,
}) => {
  const submitted = tickets.filter((t) => !t.is_draft);
  const drafts = tickets.filter((t) => Boolean(t.is_draft));
  const openCount = submitted.filter((t) => t.status === 'OPEN' || t.status === 'ASSIGNED').length;
  const inProgressCount = submitted.filter((t) => t.status === 'IN PROGRESS').length;
  const resolvedCount = submitted.filter((t) => t.status === 'RESOLVED').length;
  const urgentTickets = submitted.filter(
    (t) => t.status !== 'RESOLVED' && (t.priority === 'High' || t.priority === 'Critical')
  );

  const defaultIds = ['recent_timeline', 'track_tickets', 'urgent_alerts', 'notifications'];
  const { customizing, setCustomizing, orderedIds, moveWidget, toggleHide } = useWidgetManager(
    defaultIds,
    preferences,
    onSavePreferences
  );

  const widgets: Record<string, WidgetDef> = {
    recent_timeline: {
      id: 'recent_timeline',
      label: 'Recent Tickets & Status Timeline',
      render: () => {
        const latest = submitted[0];
        return (
          <div className="bg-white border border-[#DCE5EA] rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-bold text-[#17243A]">
                Latest Ticket Status Timeline
              </h2>
              {latest && (
                <button
                  type="button"
                  onClick={() => onSelectTicket(latest.id)}
                  className="text-xs font-semibold text-[#17243A] hover:underline"
                >
                  Open {latest.ticket_code}
                </button>
              )}
            </div>
            {!latest ? (
              <div className="text-xs text-[#7893AC] py-4">
                No tickets reported yet. Click "Report Issue" to log your first campus issue.
              </div>
            ) : (
              <div>
                <div className="text-sm font-semibold text-[#17243A]">{latest.title}</div>
                <div className="mt-1 text-xs text-[#7893AC]">
                  {latest.building} · {latest.room_lab} · Updated {formatShortDate(latest.updated_at)}
                </div>
                <div className="mt-4 grid grid-cols-4 gap-2">
                  {(['OPEN', 'ASSIGNED', 'IN PROGRESS', 'RESOLVED'] as const).map((step, idx) => {
                    const currentIdx = ['OPEN', 'ASSIGNED', 'IN PROGRESS', 'RESOLVED'].indexOf(latest.status);
                    const reached = idx <= currentIdx;
                    return (
                      <div key={step} className="space-y-1.5">
                        <div
                          className={`h-1.5 rounded-full ${
                            reached
                              ? latest.status === 'RESOLVED'
                                ? 'bg-[#263F37]'
                                : 'bg-[#17243A]'
                              : 'bg-[#DCE5EA]'
                          }`}
                        />
                        <div className={`text-[11px] font-medium ${reached ? 'text-[#17243A]' : 'text-[#7893AC]'}`}>
                          {step}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      },
    },
    track_tickets: {
      id: 'track_tickets',
      label: 'Track My Tickets & Drafts',
      render: () => (
        <div className="bg-white border border-[#DCE5EA] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5EA] flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#17243A]">Track My Tickets</h2>
            <span className="text-xs text-[#7893AC] tabular-nums">{submitted.length} submitted</span>
          </div>
          {submitted.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#7893AC]">
              You have no submitted tickets yet.
            </div>
          ) : (
            <div className="divide-y divide-[#DCE5EA]">
              {submitted.slice(0, 6).map((t) => (
                <div
                  key={t.id}
                  onClick={() => onSelectTicket(t.id)}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#F7F8FA] cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#7893AC]">
                      <span className="font-mono-tabular font-semibold text-[#17243A]">{t.ticket_code}</span>
                      <span>·</span>
                      <span>{t.category}</span>
                      <span>·</span>
                      <span>{t.building} ({t.room_lab})</span>
                    </div>
                    <div className="mt-0.5 text-sm font-medium text-[#17243A] truncate">{t.title}</div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <PriorityLabel priority={t.priority} />
                    <StatusLabel status={t.status} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {drafts.length > 0 && (
            <div className="px-5 py-3 bg-[#F7F8FA] border-t border-[#DCE5EA]">
              <div className="text-[11px] font-semibold text-[#7893AC] mb-2">Saved Drafts ({drafts.length})</div>
              <div className="space-y-1.5">
                {drafts.map((d) => (
                  <div key={d.id} className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#17243A] truncate">{d.title}</span>
                    <button
                      type="button"
                      onClick={() => onReportNew(d)}
                      className="inline-flex items-center gap-1 font-semibold text-[#17243A] hover:underline shrink-0"
                    >
                      <FileEdit className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ),
    },
    urgent_alerts: {
      id: 'urgent_alerts',
      label: 'Urgent Ticket Alerts',
      render: () => (
        <div className="bg-white border border-[#DCE5EA] rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-[#17243A] mb-3">
            High & Critical Priority Alerts
          </h2>
          {urgentTickets.length === 0 ? (
            <div className="text-xs text-[#7893AC]">No unresolved high-priority tickets.</div>
          ) : (
            <div className="space-y-2.5">
              {urgentTickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTicket(t.id)}
                  className="w-full text-left p-3 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] hover:border-[#7893AC] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#17243A] truncate">{t.title}</div>
                    <div className="text-[11px] text-[#7893AC] font-mono-tabular">
                      {t.ticket_code} · {t.room_lab}
                    </div>
                  </div>
                  <PriorityLabel priority={t.priority} />
                </button>
              ))}
            </div>
          )}
        </div>
      ),
    },
    notifications: {
      id: 'notifications',
      label: 'Recent Notifications',
      render: () => (
        <div className="bg-white border border-[#DCE5EA] rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-[#17243A] mb-3 flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#7893AC]" />
            <span>Recent Notifications</span>
          </h2>
          {notifications.length === 0 ? (
            <div className="text-xs text-[#7893AC]">You are all caught up.</div>
          ) : (
            <div className="divide-y divide-[#DCE5EA]">
              {notifications.slice(0, 5).map((n) => (
                <div
                  key={n.id}
                  onClick={() => n.ticket_id && onSelectTicket(n.ticket_id)}
                  className={`py-2.5 text-xs ${n.ticket_id ? 'cursor-pointer hover:bg-[#F7F8FA]' : ''}`}
                >
                  <div className="font-semibold text-[#17243A]">{n.title}</div>
                  <div className="mt-0.5 text-[#52657D]">{n.message}</div>
                  <div className="mt-1 text-[10px] font-mono-tabular text-[#7893AC]">
                    {formatShortDate(n.created_at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    },
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#17243A]">
            Welcome back, {user.full_name}
          </h1>
          <p className="mt-1 text-xs text-[#7893AC]">
            {user.department} · Student ID <span className="font-mono-tabular">{user.external_id}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <CustomizeToolbar
            customizing={customizing}
            setCustomizing={setCustomizing}
            orderedIds={orderedIds}
            widgetLabels={Object.fromEntries(Object.values(widgets).map((w) => [w.id, w.label]))}
            hiddenWidgets={preferences.hiddenWidgets}
            moveWidget={moveWidget}
            toggleHide={toggleHide}
          />
          <button
            type="button"
            onClick={() => onReportNew(null)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#17243A] text-white text-xs font-semibold hover:bg-[#223554] whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Quick Report Issue</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Reported Tickets" value={submitted.length} />
        <KpiCard label="Open / Queued" value={openCount} />
        <KpiCard label="In Progress" value={inProgressCount} />
        <KpiCard label="Resolved" value={resolvedCount} />
      </div>

      <div className="space-y-5">
        {orderedIds
          .filter((id) => !preferences.hiddenWidgets.includes(id))
          .map((id) => (
            <React.Fragment key={id}>{widgets[id]?.render()}</React.Fragment>
          ))}
      </div>
    </div>
  );
};

/* ============================================================================
   2. TEACHER / STAFF DASHBOARD
============================================================================ */
export const TeacherDashboard: React.FC<DashboardBaseProps> = ({
  user,
  tickets,
  notifications,
  preferences,
  onSavePreferences,
  onSelectTicket,
  onReportNew,
}) => {
  const [deptTickets, setDeptTickets] = useState<Ticket[]>([]);

  useEffect(() => {
    apiFetch<{ tickets: Ticket[] }>('/api/tickets/department')
      .then((res) => setDeptTickets(res.tickets || []))
      .catch(() => {});
  }, [tickets.length]);

  const submitted = tickets.filter((t) => !t.is_draft);
  const openCount = submitted.filter((t) => t.status === 'OPEN' || t.status === 'ASSIGNED').length;
  const inProgressCount = submitted.filter((t) => t.status === 'IN PROGRESS').length;
  const resolvedCount = submitted.filter((t) => t.status === 'RESOLVED').length;

  const defaultIds = ['my_reports', 'dept_reports', 'notifications'];
  const { customizing, setCustomizing, orderedIds, moveWidget, toggleHide } = useWidgetManager(
    defaultIds,
    preferences,
    onSavePreferences
  );

  const widgets: Record<string, WidgetDef> = {
    my_reports: {
      id: 'my_reports',
      label: 'My Reported Issues',
      render: () => (
        <div className="bg-white border border-[#DCE5EA] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5EA] flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#17243A]">My Recent Reports</h2>
            <span className="text-xs text-[#7893AC] tabular-nums">{submitted.length} total</span>
          </div>
          {submitted.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#7893AC]">No faculty reports filed yet.</div>
          ) : (
            <div className="divide-y divide-[#DCE5EA]">
              {submitted.map((t) => (
                <div
                  key={t.id}
                  onClick={() => onSelectTicket(t.id)}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#F7F8FA] cursor-pointer"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#7893AC]">
                      <span className="font-mono-tabular font-semibold text-[#17243A]">{t.ticket_code}</span>
                      <span>·</span>
                      <span>{t.building} ({t.room_lab})</span>
                    </div>
                    <div className="mt-0.5 text-sm font-medium text-[#17243A]">{t.title}</div>
                  </div>
                  <div className="flex items-center gap-4">
                    <PriorityLabel priority={t.priority} />
                    <StatusLabel status={t.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    },
    dept_reports: {
      id: 'dept_reports',
      label: 'Department-Related Reports',
      render: () => (
        <div className="bg-white border border-[#DCE5EA] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5EA] flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#17243A]">
                {user.department} Department Activity
              </h2>
              <p className="text-[11px] text-[#7893AC]">
                Read-only awareness of non-confidential issues in your department
              </p>
            </div>
            <span className="text-xs text-[#7893AC] tabular-nums">{deptTickets.length} issues</span>
          </div>
          {deptTickets.length === 0 ? (
            <div className="p-6 text-xs text-[#7893AC]">No department reports logged.</div>
          ) : (
            <div className="divide-y divide-[#DCE5EA]">
              {deptTickets.slice(0, 6).map((dt) => (
                <div key={dt.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-[#17243A] truncate">{dt.title}</div>
                    <div className="text-[#7893AC]">
                      <span className="font-mono-tabular">{dt.ticket_code}</span> · {dt.building} ({dt.room_lab}) · Reported by {dt.reporter_name}
                    </div>
                  </div>
                  <StatusLabel status={dt.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    },
    notifications: {
      id: 'notifications',
      label: 'Notifications',
      render: () => (
        <div className="bg-white border border-[#DCE5EA] rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-[#17243A] mb-3">Notifications</h2>
          {notifications.length === 0 ? (
            <div className="text-xs text-[#7893AC]">No notifications yet.</div>
          ) : (
            <div className="divide-y divide-[#DCE5EA]">
              {notifications.slice(0, 5).map((n) => (
                <div
                  key={n.id}
                  onClick={() => n.ticket_id && onSelectTicket(n.ticket_id)}
                  className="py-2.5 text-xs cursor-pointer hover:bg-[#F7F8FA]"
                >
                  <div className="font-semibold text-[#17243A]">{n.title}</div>
                  <div className="text-[#52657D]">{n.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    },
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#17243A]">
            {user.full_name}
          </h1>
          <p className="mt-1 text-xs text-[#7893AC]">
            Faculty / Staff · {user.department} · <span className="font-mono-tabular">{user.external_id}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <CustomizeToolbar
            customizing={customizing}
            setCustomizing={setCustomizing}
            orderedIds={orderedIds}
            widgetLabels={Object.fromEntries(Object.values(widgets).map((w) => [w.id, w.label]))}
            hiddenWidgets={preferences.hiddenWidgets}
            moveWidget={moveWidget}
            toggleHide={toggleHide}
          />
          <button
            type="button"
            onClick={() => onReportNew(null)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#17243A] text-white text-xs font-semibold hover:bg-[#223554] whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Report an Issue</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Reported Issues" value={submitted.length} />
        <KpiCard label="Open / Assigned" value={openCount} />
        <KpiCard label="In Progress" value={inProgressCount} />
        <KpiCard label="Resolved" value={resolvedCount} />
      </div>

      <div className="space-y-5">
        {orderedIds
          .filter((id) => !preferences.hiddenWidgets.includes(id))
          .map((id) => (
            <React.Fragment key={id}>{widgets[id]?.render()}</React.Fragment>
          ))}
      </div>
    </div>
  );
};

/* ============================================================================
   3. TECHNICIAN DASHBOARD (WITH 3-COLUMN KANBAN BOARD)
============================================================================ */
export const TechnicianDashboard: React.FC<DashboardBaseProps> = ({
  user,
  tickets,
  notifications,
  preferences,
  onSavePreferences,
  onSelectTicket,
  onRefresh,
}) => {
  const [resolveTarget, setResolveTarget] = useState<Ticket | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [timeSpent, setTimeSpent] = useState('30');
  const [modalError, setModalError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const assignedCol = tickets.filter((t) => t.status === 'ASSIGNED');
  const inProgressCol = tickets.filter((t) => t.status === 'IN PROGRESS');
  const resolvedCol = tickets.filter((t) => t.status === 'RESOLVED');

  const defaultIds = ['kanban', 'workload', 'recent_activity'];
  const { customizing, setCustomizing, orderedIds, moveWidget, toggleHide } = useWidgetManager(
    defaultIds,
    preferences,
    onSavePreferences
  );

  const handleStartWork = async (ticketId: number) => {
    setActionBusy(true);
    try {
      await apiFetch(`/api/tickets/${ticketId}/status`, {
        method: 'POST',
        body: JSON.stringify({ new_status: 'IN PROGRESS', note: 'Technician started diagnostics from Kanban board.' }),
      });
      onRefresh();
    } finally {
      setActionBusy(false);
    }
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveTarget) return;
    if (!resolutionNote.trim()) {
      setModalError('Resolution note is mandatory before resolving a ticket.');
      return;
    }
    setModalError('');
    setActionBusy(true);
    try {
      await apiFetch(`/api/tickets/${resolveTarget.id}/status`, {
        method: 'POST',
        body: JSON.stringify({
          new_status: 'RESOLVED',
          resolution_note: resolutionNote,
          time_spent_minutes: Number(timeSpent) || 0,
        }),
      });
      setResolveTarget(null);
      setResolutionNote('');
      onRefresh();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to resolve ticket.');
    } finally {
      setActionBusy(false);
    }
  };

  const widgets: Record<string, WidgetDef> = {
    kanban: {
      id: 'kanban',
      label: 'Technician Kanban Board',
      render: () => (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#17243A]">
              Assigned Work Board
            </h2>
            <span className="text-xs text-[#7893AC]">
              Move tickets from Assigned → In Progress → Resolved
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {[
              { title: 'Assigned', items: assignedCol, status: 'ASSIGNED' },
              { title: 'In Progress', items: inProgressCol, status: 'IN PROGRESS' },
              { title: 'Resolved', items: resolvedCol, status: 'RESOLVED' },
            ].map((col) => (
              <div
                key={col.status}
                className="bg-white border border-[#DCE5EA] rounded-xl p-4 flex flex-col gap-3"
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-[#DCE5EA]">
                  <span className="font-display text-sm font-bold text-[#17243A]">{col.title}</span>
                  <span className="font-mono-tabular text-xs font-semibold text-[#7893AC]">
                    {col.items.length}
                  </span>
                </div>

                {col.items.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#7893AC]">No tickets in {col.title}</div>
                ) : (
                  <div className="space-y-3">
                    {col.items.map((t) => (
                      <div
                        key={t.id}
                        className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono-tabular font-semibold text-[#17243A]">
                            {t.ticket_code}
                          </span>
                          <PriorityLabel priority={t.priority} />
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectTicket(t.id)}
                          className="text-left text-xs font-semibold text-[#17243A] hover:underline line-clamp-2"
                        >
                          {t.title}
                        </button>

                        <div className="text-[11px] text-[#52657D]">
                          {t.building} · {t.room_lab} · {t.category}
                        </div>

                        <div className="pt-2 border-t border-[#DCE5EA] flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectTicket(t.id)}
                            className="text-[11px] font-semibold text-[#52657D] hover:text-[#17243A]"
                          >
                            Details
                          </button>

                          {col.status === 'ASSIGNED' && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => handleStartWork(t.id)}
                              className="px-2.5 py-1 rounded bg-[#17243A] text-white text-[11px] font-semibold hover:bg-[#223554]"
                            >
                              Start Work
                            </button>
                          )}

                          {col.status === 'IN PROGRESS' && (
                            <button
                              type="button"
                              onClick={() => {
                                setResolveTarget(t);
                                setModalError('');
                              }}
                              className="px-2.5 py-1 rounded bg-[#263F37] text-white text-[11px] font-semibold hover:bg-[#1C302A]"
                            >
                              Resolve
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ),
    },
    workload: {
      id: 'workload',
      label: 'Workload Overview',
      render: () => {
        const active = assignedCol.length + inProgressCol.length;
        const criticalHigh = tickets.filter(
          (t) => t.status !== 'RESOLVED' && (t.priority === 'Critical' || t.priority === 'High')
        ).length;
        return (
          <div className="bg-white border border-[#DCE5EA] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#17243A]">Workload Overview</h2>
              <p className="mt-1 text-xs text-[#52657D]">
                You currently have <span className="font-semibold text-[#17243A] tabular-nums">{active}</span> active
                assignments ({criticalHigh} high/critical priority).
              </p>
            </div>
            <div className="w-full sm:w-64">
              <div className="flex justify-between text-[11px] text-[#7893AC] mb-1">
                <span>Completion Rate</span>
                <span className="font-mono-tabular font-semibold text-[#17243A]">
                  {tickets.length ? Math.round((resolvedCol.length / tickets.length) * 100) : 0}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-[#DCE5EA] overflow-hidden">
                <div
                  className="h-full bg-[#263F37]"
                  style={{ width: `${tickets.length ? (resolvedCol.length / tickets.length) * 100 : 0}%` }}
                />
              </div>
            </div>
          </div>
        );
      },
    },
    recent_activity: {
      id: 'recent_activity',
      label: 'Recent Activity',
      render: () => (
        <div className="bg-white border border-[#DCE5EA] rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-[#17243A] mb-3">Recent Assignment & Updates</h2>
          {notifications.length === 0 ? (
            <div className="text-xs text-[#7893AC]">No recent activity notifications.</div>
          ) : (
            <div className="divide-y divide-[#DCE5EA]">
              {notifications.slice(0, 5).map((n) => (
                <div
                  key={n.id}
                  onClick={() => n.ticket_id && onSelectTicket(n.ticket_id)}
                  className="py-2.5 text-xs cursor-pointer hover:bg-[#F7F8FA]"
                >
                  <div className="font-semibold text-[#17243A]">{n.title}</div>
                  <div className="text-[#52657D]">{n.message}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    },
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#17243A]">
            Technician Workspace · {user.full_name}
          </h1>
          <p className="mt-1 text-xs text-[#7893AC]">
            {user.department} · ID <span className="font-mono-tabular">{user.external_id}</span>
          </p>
        </div>

        <CustomizeToolbar
          customizing={customizing}
          setCustomizing={setCustomizing}
          orderedIds={orderedIds}
          widgetLabels={Object.fromEntries(Object.values(widgets).map((w) => [w.id, w.label]))}
          hiddenWidgets={preferences.hiddenWidgets}
          moveWidget={moveWidget}
          toggleHide={toggleHide}
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Assigned" value={tickets.length} />
        <KpiCard label="Pending Start (Assigned)" value={assignedCol.length} />
        <KpiCard label="In Progress" value={inProgressCol.length} />
        <KpiCard label="Resolved" value={resolvedCol.length} />
      </div>

      <div className="space-y-5">
        {orderedIds
          .filter((id) => !preferences.hiddenWidgets.includes(id))
          .map((id) => (
            <React.Fragment key={id}>{widgets[id]?.render()}</React.Fragment>
          ))}
      </div>

      {/* RESOLVE MODAL WITH MANDATORY NOTE */}
      {resolveTarget && (
        <div className="fixed inset-0 z-50 bg-[#17243A]/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE5EA] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-mono-tabular font-semibold text-[#7893AC]">
                  {resolveTarget.ticket_code}
                </div>
                <h3 className="font-display text-lg font-bold text-[#17243A]">
                  Complete & Resolve Ticket
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="p-1 text-[#7893AC] hover:text-[#17243A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-lg bg-[#FDF2F2] border border-[#F5C2C2] text-xs text-[#8C1D18]">
                {modalError}
              </div>
            )}

            <form onSubmit={handleResolveSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#17243A] mb-1">
                  Mandatory Resolution Note <span className="text-[#9E2A2B]">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Describe the root cause and fix verified..."
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#17243A] mb-1">
                  Time Spent (minutes)
                </label>
                <input
                  type="number"
                  min={1}
                  value={timeSpent}
                  onChange={(e) => setTimeSpent(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs font-mono-tabular"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResolveTarget(null)}
                  className="px-4 py-2 rounded-lg border border-[#DCE5EA] text-xs font-semibold text-[#52657D]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="px-4 py-2 rounded-lg bg-[#263F37] text-white text-xs font-semibold"
                >
                  {actionBusy ? 'Saving...' : 'Confirm Resolution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   4. ADMIN DASHBOARD & ANALYTICS INTELLIGENCE
============================================================================ */
export const AdminDashboard: React.FC<
  DashboardBaseProps & { activeSection?: 'overview' | 'analytics' | 'technicians' }
> = ({
  user,
  tickets,
  preferences,
  onSavePreferences,
  onSelectTicket,
  onRefresh,
  activeSection = 'overview',
}) => {
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [technicians, setTechnicians] = useState<TechnicianSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [assignModalTicket, setAssignModalTicket] = useState<Ticket | null>(null);
  const [selectedTechId, setSelectedTechId] = useState('');
  const [assignReason, setAssignReason] = useState('');
  const [assignError, setAssignError] = useState('');

  // Create technician form
  const [newTechId, setNewTechId] = useState('');
  const [newTechName, setNewTechName] = useState('');
  const [newTechEmail, setNewTechEmail] = useState('');
  const [newTechDept, setNewTechDept] = useState('Network & IT Infrastructure');
  const [newTechPass, setNewTechPass] = useState('');
  const [techMsg, setTechMsg] = useState('');
  const [techErr, setTechErr] = useState('');

  const loadAdminData = async () => {
    try {
      const [an, techs] = await Promise.all([
        apiFetch<AnalyticsData>('/api/analytics'),
        apiFetch<{ technicians: TechnicianSummary[] }>('/api/admin/technicians'),
      ]);
      setAnalytics(an);
      setTechnicians(techs.technicians || []);
    } catch {
      // handled gracefully
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [tickets]);

  const defaultIds = ['ticket_table', 'campus_intelligence', 'analytics_grid', 'tech_performance', 'reopen_queue'];
  const { customizing, setCustomizing, orderedIds, moveWidget, toggleHide } = useWidgetManager(
    defaultIds,
    preferences,
    onSavePreferences
  );

  const handleAssignSubmit = async (actionType: 'ASSIGN' | 'REASSIGN' | 'RETURN') => {
    if (!assignModalTicket) return;
    setAssignError('');
    try {
      await apiFetch(`/api/tickets/${assignModalTicket.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          technician_id: actionType === 'RETURN' ? null : Number(selectedTechId),
          action_type: actionType,
          reason: assignReason,
        }),
      });
      setAssignModalTicket(null);
      setAssignReason('');
      await loadAdminData();
      onRefresh();
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'Assignment failed.');
    }
  };

  const handleCreateTechnician = async (e: React.FormEvent) => {
    e.preventDefault();
    setTechErr('');
    setTechMsg('');
    try {
      await apiFetch('/api/admin/technicians', {
        method: 'POST',
        body: JSON.stringify({
          external_id: newTechId,
          full_name: newTechName,
          email: newTechEmail,
          department: newTechDept,
          password: newTechPass,
        }),
      });
      setTechMsg(`Technician account ${newTechId} provisioned successfully.`);
      setNewTechId('');
      setNewTechName('');
      setNewTechEmail('');
      setNewTechPass('');
      loadAdminData();
    } catch (err) {
      setTechErr(err instanceof Error ? err.message : 'Failed to create technician.');
    }
  };

  const filteredTickets = statusFilter
    ? tickets.filter((t) => t.status === statusFilter)
    : tickets;

  const avgHours =
    analytics?.summary.avg_resolution_hours != null
      ? `${analytics.summary.avg_resolution_hours.toFixed(1)}h`
      : '—';

  const BarList: React.FC<{ title: string; items: Array<{ label: string; count: number }> }> = ({
    title,
    items,
  }) => {
    const max = Math.max(1, ...items.map((i) => i.count));
    return (
      <div className="bg-white border border-[#DCE5EA] rounded-xl p-5 space-y-3">
        <h3 className="font-display text-sm font-bold text-[#17243A]">{title}</h3>
        {items.length === 0 ? (
          <div className="text-xs text-[#7893AC]">No data available yet.</div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#17243A] truncate">{item.label}</span>
                  <span className="font-mono-tabular font-semibold text-[#52657D]">{item.count}</span>
                </div>
                <div className="h-1.5 rounded-full bg-[#F7F8FA] overflow-hidden">
                  <div
                    className="h-full bg-[#17243A]"
                    style={{ width: `${(item.count / max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const widgets: Record<string, WidgetDef> = {
    ticket_table: {
      id: 'ticket_table',
      label: 'Ticket Management Table',
      render: () => (
        <div className="bg-white border border-[#DCE5EA] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5EA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-[#17243A]">
              Campus Ticket Queue
            </h2>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA]">
              {['', 'OPEN', 'ASSIGNED', 'IN PROGRESS', 'RESOLVED'].map((st) => (
                <button
                  key={st || 'ALL'}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    statusFilter === st ? 'bg-[#17243A] text-white' : 'text-[#52657D] hover:text-[#17243A]'
                  }`}
                >
                  {st || 'All'}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DCE5EA] bg-[#F7F8FA] text-[11px] font-semibold uppercase tracking-wider text-[#7893AC]">
                  <th className="py-2.5 px-4">ID</th>
                  <th className="py-2.5 px-4">Issue</th>
                  <th className="py-2.5 px-4">Location</th>
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Technician</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5EA] text-xs">
                {filteredTickets.map((t) => (
                  <tr key={t.id} className="hover:bg-[#F7F8FA]">
                    <td
                      onClick={() => onSelectTicket(t.id)}
                      className="py-3 px-4 font-mono-tabular font-semibold text-[#17243A] cursor-pointer whitespace-nowrap"
                    >
                      {t.ticket_code}
                    </td>
                    <td
                      onClick={() => onSelectTicket(t.id)}
                      className="py-3 px-4 font-medium text-[#17243A] max-w-xs truncate cursor-pointer"
                    >
                      {t.title}
                    </td>
                    <td className="py-3 px-4 text-[#52657D] whitespace-nowrap">
                      {t.building} · {t.room_lab}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <PriorityLabel priority={t.priority} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusLabel status={t.status} />
                    </td>
                    <td className="py-3 px-4 text-[#52657D] whitespace-nowrap">
                      {t.technician_name || 'Unassigned'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {t.status !== 'RESOLVED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAssignModalTicket(t);
                            setSelectedTechId(t.assigned_technician_id ? String(t.assigned_technician_id) : '');
                            setAssignError('');
                          }}
                          className="px-2.5 py-1 rounded bg-[#17243A] text-white text-[11px] font-semibold hover:bg-[#223554]"
                        >
                          {t.assigned_technician_id ? 'Reassign' : 'Assign'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectTicket(t.id)}
                        className="px-2.5 py-1 rounded border border-[#DCE5EA] text-[#17243A] text-[11px] font-semibold hover:border-[#7893AC]"
                      >
                        Track
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ),
    },
    campus_intelligence: {
      id: 'campus_intelligence',
      label: 'Recurring Issue Detection & Campus Intelligence',
      render: () => (
        <div className="bg-white border border-[#DCE5EA] rounded-xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="w-4 h-4 text-[#17243A]" />
            <h2 className="font-display text-base font-bold text-[#17243A]">
              Recurring Issue Detection & Campus Intelligence
            </h2>
          </div>
          {!analytics || analytics.recurringHotspots.length === 0 ? (
            <div className="text-xs text-[#7893AC]">
              No recurring location/category hotspots detected yet (threshold: 2+ reports in same room & category).
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {analytics.recurringHotspots.map((spot, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-bold text-[#17243A]">
                      {spot.building} · {spot.room_lab}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#52657D]">
                      Recurring <span className="font-semibold">{spot.category}</span> failures detected
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-tabular text-sm font-bold text-[#17243A]">
                      {spot.ticket_count} reports
                    </div>
                    <div className="text-[11px] text-[#B45309] tabular-nums">
                      {spot.active_count} active
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ),
    },
    analytics_grid: {
      id: 'analytics_grid',
      label: 'Category, Location & Department Analytics',
      render: () => (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <BarList title="Category-Wise Distribution" items={analytics?.byCategory || []} />
          <BarList title="Location-Wise Issues" items={analytics?.byBuilding || []} />
          <BarList title="Department Trends" items={analytics?.byDepartment || []} />
        </div>
      ),
    },
    tech_performance: {
      id: 'tech_performance',
      label: 'Technician Workload & Provisioning',
      render: () => (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white border border-[#DCE5EA] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE5EA]">
              <h2 className="font-display text-base font-bold text-[#17243A]">
                Technician Workload & Performance
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE5EA] bg-[#F7F8FA] text-[11px] text-[#7893AC] uppercase">
                    <th className="py-2.5 px-4">Technician</th>
                    <th className="py-2.5 px-4">Specialty</th>
                    <th className="py-2.5 px-4 text-right">Assigned</th>
                    <th className="py-2.5 px-4 text-right">In Progress</th>
                    <th className="py-2.5 px-4 text-right">Resolved</th>
                    <th className="py-2.5 px-4 text-right">Avg Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE5EA]">
                  {technicians.map((tech) => (
                    <tr key={tech.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#17243A]">{tech.full_name}</div>
                        <div className="text-[11px] font-mono-tabular text-[#7893AC]">{tech.external_id}</div>
                      </td>
                      <td className="py-3 px-4 text-[#52657D]">{tech.department}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular">{tech.assigned_count || 0}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular">{tech.in_progress_count || 0}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#263F37]">
                        {tech.resolved_count || 0}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-[#52657D]">
                        {tech.avg_minutes ? `${Math.round(tech.avg_minutes)}m` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form onSubmit={handleCreateTechnician} className="bg-white border border-[#DCE5EA] rounded-xl p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#17243A] flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-[#7893AC]" />
              <span>Provision Technician Account</span>
            </h3>
            {techErr && <div className="p-2.5 rounded bg-[#FDF2F2] text-xs text-[#8C1D18]">{techErr}</div>}
            {techMsg && <div className="p-2.5 rounded bg-[#EFF6F3] text-xs text-[#263F37]">{techMsg}</div>}
            <input
              type="text"
              required
              value={newTechId}
              onChange={(e) => setNewTechId(e.target.value)}
              placeholder="Technician ID (e.g. TECH-2026-003)"
              className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs font-mono-tabular"
            />
            <input
              type="text"
              required
              value={newTechName}
              onChange={(e) => setNewTechName(e.target.value)}
              placeholder="Full Name"
              className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
            />
            <input
              type="email"
              required
              value={newTechEmail}
              onChange={(e) => setNewTechEmail(e.target.value)}
              placeholder="College Email"
              className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
            />
            <input
              type="text"
              required
              value={newTechDept}
              onChange={(e) => setNewTechDept(e.target.value)}
              placeholder="Specialty / Department"
              className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newTechPass}
              onChange={(e) => setNewTechPass(e.target.value)}
              placeholder="Initial Password (min 8 chars)"
              className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
            />
            <button
              type="submit"
              className="w-full py-2 px-3 rounded-lg bg-[#17243A] text-white text-xs font-semibold hover:bg-[#223554]"
            >
              Create Technician Account
            </button>
          </form>
        </div>
      ),
    },
    reopen_queue: {
      id: 'reopen_queue',
      label: 'Pending Reopen & Recovery Requests',
      render: () => {
        const reopens = analytics?.pendingReopens || [];
        const recoveries = analytics?.recoveryRequests || [];
        if (reopens.length === 0 && recoveries.length === 0) return null;
        return (
          <div className="bg-white border border-[#DCE5EA] rounded-xl p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-[#17243A]">
              Pending Administrative Reviews
            </h2>
            {reopens.map((rr) => (
              <div
                key={rr.id}
                className="p-3.5 rounded-lg bg-[#FFFBEB] border border-[#F59E0B] flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-mono-tabular font-bold text-[#17243A]">{rr.ticket_code}</span> ·{' '}
                  <span className="font-semibold">{rr.requested_by_name}</span> requested reopening: {rr.reason}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTicket(rr.ticket_id)}
                  className="px-3 py-1.5 rounded bg-[#17243A] text-white font-semibold shrink-0"
                >
                  Review
                </button>
              </div>
            ))}
            {recoveries.map((rec) => (
              <div key={rec.id} className="p-3 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs">
                <span className="font-semibold text-[#17243A]">Account Recovery Request:</span>{' '}
                <span className="font-mono-tabular">{rec.external_id}</span> ({rec.role}) · {rec.email} — {rec.reason}
              </div>
            ))}
          </div>
        );
      },
    },
  };

  const sectionFilteredIds =
    activeSection === 'analytics'
      ? ['campus_intelligence', 'analytics_grid']
      : activeSection === 'technicians'
      ? ['tech_performance']
      : orderedIds.filter((id) => !preferences.hiddenWidgets.includes(id));

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#17243A]">
            {activeSection === 'analytics'
              ? 'Campus Issue Analytics & Intelligence'
              : activeSection === 'technicians'
              ? 'Technician Roster & Provisioning'
              : 'Campus Operations Console'}
          </h1>
          <p className="mt-1 text-xs text-[#7893AC]">
            Signed in as {user.full_name} (<span className="font-mono-tabular">{user.external_id}</span>) · Real-time SQLite aggregations
          </p>
        </div>

        {activeSection === 'overview' && (
          <CustomizeToolbar
            customizing={customizing}
            setCustomizing={setCustomizing}
            orderedIds={orderedIds}
            widgetLabels={Object.fromEntries(Object.values(widgets).map((w) => [w.id, w.label]))}
            hiddenWidgets={preferences.hiddenWidgets}
            moveWidget={moveWidget}
            toggleHide={toggleHide}
          />
        )}
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <KpiCard label="Total Tickets" value={analytics?.summary.total ?? tickets.length} />
        <KpiCard label="Pending (Open)" value={analytics?.summary.open_count ?? 0} />
        <KpiCard label="Assigned" value={analytics?.summary.assigned_count ?? 0} />
        <KpiCard label="In Progress" value={analytics?.summary.in_progress_count ?? 0} />
        <KpiCard label="Resolved" value={analytics?.summary.resolved_count ?? 0} />
        <KpiCard label="Avg Resolution" value={avgHours} sub="From resolved tickets" />
      </div>

      <div className="space-y-5">
        {sectionFilteredIds.map((id) => (
          <React.Fragment key={id}>{widgets[id]?.render()}</React.Fragment>
        ))}
      </div>

      {/* ADMIN ASSIGN / REASSIGN / RETURN MODAL */}
      {assignModalTicket && (
        <div className="fixed inset-0 z-50 bg-[#17243A]/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE5EA] rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-mono-tabular font-semibold text-[#7893AC]">
                  {assignModalTicket.ticket_code}
                </div>
                <h3 className="font-display text-lg font-bold text-[#17243A]">
                  {assignModalTicket.assigned_technician_id ? 'Reassign or Return Ticket' : 'Assign Technician'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalTicket(null)}
                className="p-1 text-[#7893AC] hover:text-[#17243A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-[#52657D]">{assignModalTicket.title}</div>

            {assignError && (
              <div className="p-3 rounded-lg bg-[#FDF2F2] border border-[#F5C2C2] text-xs text-[#8C1D18]">
                {assignError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#17243A] mb-1">
                  Verified Technician
                </label>
                <select
                  value={selectedTechId}
                  onChange={(e) => setSelectedTechId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                >
                  <option value="">-- Select Technician --</option>
                  {technicians.map((tech) => (
                    <option key={tech.id} value={tech.id}>
                      {tech.full_name} ({tech.assigned_count + tech.in_progress_count} active · {tech.department})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#17243A] mb-1">
                  Reason / Assignment Note
                </label>
                <textarea
                  rows={2}
                  value={assignReason}
                  onChange={(e) => setAssignReason(e.target.value)}
                  placeholder="Mandatory when reassigning or returning to Open..."
                  className="w-full px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs"
                />
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    handleAssignSubmit(assignModalTicket.assigned_technician_id ? 'REASSIGN' : 'ASSIGN')
                  }
                  className="w-full py-2.5 px-3 rounded-lg bg-[#17243A] text-white text-xs font-semibold"
                >
                  {assignModalTicket.assigned_technician_id ? 'Confirm Reassignment' : 'Assign Technician'}
                </button>
                {assignModalTicket.assigned_technician_id && (
                  <button
                    type="button"
                    onClick={() => handleAssignSubmit('RETURN')}
                    className="w-full py-2 px-3 rounded-lg border border-[#DCE5EA] text-[#9E2A2B] text-xs font-semibold"
                  >
                    Return to Open Queue (Requires Reason)
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
