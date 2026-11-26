import React, { useState } from 'react';
import {
  LayoutDashboard,
  PlusCircle,
  Search,
  Ticket as TicketIcon,
  BarChart3,
  Users,
  Bell,
  HelpCircle,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Check,
} from 'lucide-react';
import { NotificationItem, User } from '../types';
import { TixoLogo } from './TixoLogo';
import { formatShortDate } from './StatusText';

export type NavTab =
  | 'dashboard'
  | 'report'
  | 'tickets'
  | 'search'
  | 'analytics'
  | 'technicians';

interface AppShellProps {
  user: User;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: number) => void;
  onMarkAllNotificationsRead: () => void;
  onOpenTicket: (ticketId: number) => void;
  onGlobalSearch: (query: string) => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  user,
  activeTab,
  onSelectTab,
  sidebarCollapsed,
  onToggleSidebar,
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onOpenTicket,
  onGlobalSearch,
  onSignOut,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const navItems: Array<{ id: NavTab; label: string; icon: React.FC<{ className?: string }> }> = (() => {
    if (user.role === 'student' || user.role === 'teacher') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'report', label: 'Report Issue', icon: PlusCircle },
        { id: 'tickets', label: 'My Tickets', icon: TicketIcon },
        { id: 'search', label: 'Search & Filter', icon: Search },
      ];
    }
    if (user.role === 'technician') {
      return [
        { id: 'dashboard', label: 'Kanban Board', icon: LayoutDashboard },
        { id: 'tickets', label: 'Assigned Tickets', icon: TicketIcon },
        { id: 'search', label: 'Search & Filter', icon: Search },
      ];
    }
    return [
      { id: 'dashboard', label: 'Operations', icon: LayoutDashboard },
      { id: 'tickets', label: 'All Tickets', icon: TicketIcon },
      { id: 'analytics', label: 'Analytics', icon: BarChart3 },
      { id: 'technicians', label: 'Technicians', icon: Users },
      { id: 'search', label: 'Search & Filter', icon: Search },
    ];
  })();

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      onGlobalSearch(searchInput);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#17243A] flex">
      {/* MOBILE OVERLAY SIDEBAR */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#17243A]/45" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 bg-white border-r border-[#DCE5EA] flex flex-col justify-between p-4 z-10">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#DCE5EA]">
                <TixoLogo compact={false} />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-[#7893AC] hover:text-[#17243A]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="mt-4 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#17243A] text-white'
                          : 'text-[#52657D] hover:bg-[#F7F8FA] hover:text-[#17243A]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[#9E2A2B] hover:bg-[#FDF2F2]"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </aside>
        </div>
      )}

      {/* DESKTOP COLLAPSIBLE SIDEBAR */}
      <aside
        className={`hidden lg:flex flex-col justify-between bg-white border-r border-[#DCE5EA] shrink-0 transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
      >
        <div className="p-4">
          <div className="flex items-center justify-between pb-4 border-b border-[#DCE5EA]">
            <TixoLogo compact={sidebarCollapsed} />
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label="Collapse sidebar"
                className="p-1.5 rounded-md text-[#7893AC] hover:text-[#17243A] hover:bg-[#F7F8FA]"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
          </div>

          {sidebarCollapsed && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Expand sidebar"
              className="mt-3 w-full flex items-center justify-center p-2 rounded-lg text-[#7893AC] hover:text-[#17243A] hover:bg-[#F7F8FA]"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}

          <nav className="mt-5 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={sidebarCollapsed ? item.label : undefined}
                  onClick={() => onSelectTab(item.id)}
                  className={`w-full flex items-center ${
                    sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
                  } py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#17243A] text-white'
                      : 'text-[#52657D] hover:bg-[#F7F8FA] hover:text-[#17243A]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span>{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#DCE5EA]">
          <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'}`}>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#17243A] truncate">{user.full_name}</div>
                <div className="text-[11px] font-mono-tabular text-[#7893AC] truncate">
                  {user.external_id}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-2 rounded-lg text-[#7893AC] hover:text-[#9E2A2B] hover:bg-[#FDF2F2] shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT SHELL */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* TOP NAVIGATION BAR */}
        <header className="h-16 bg-white border-b border-[#DCE5EA] px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-[#17243A] hover:bg-[#F7F8FA]"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#7893AC] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Global search (Ticket ID, title, room)..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA] text-xs text-[#17243A] focus:bg-white focus:outline-none focus:border-[#17243A]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* NOTIFICATIONS DROPDOWN */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative p-2 rounded-lg text-[#52657D] hover:text-[#17243A] hover:bg-[#F7F8FA]"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#17243A] text-white text-[10px] font-mono-tabular font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-[#DCE5EA] rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#DCE5EA] flex items-center justify-between">
                    <span className="text-xs font-bold text-[#17243A]">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllNotificationsRead}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#17243A] hover:underline"
                      >
                        <Check className="w-3 h-3" />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#DCE5EA]">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#7893AC]">No notifications yet.</div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => {
                            if (!n.is_read) onMarkNotificationRead(n.id);
                            if (n.ticket_id) onOpenTicket(n.ticket_id);
                            setNotifOpen(false);
                          }}
                          className={`p-3.5 text-xs cursor-pointer hover:bg-[#F7F8FA] ${
                            !n.is_read ? 'bg-[#F3F1FA]/45' : ''
                          }`}
                        >
                          <div className="font-semibold text-[#17243A]">{n.title}</div>
                          <div className="mt-0.5 text-[#52657D] line-clamp-2">{n.message}</div>
                          <div className="mt-1 text-[10px] font-mono-tabular text-[#7893AC]">
                            {formatShortDate(n.created_at)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* HELP BUTTON */}
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Help & Workflow Guide"
              className="p-2 rounded-lg text-[#52657D] hover:text-[#17243A] hover:bg-[#F7F8FA]"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            {/* PROFILE MENU */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-lg border border-[#DCE5EA] hover:border-[#7893AC] text-left"
              >
                <div className="w-6 h-6 rounded-md bg-[#17243A] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {user.full_name.charAt(0).toUpperCase()}
                </div>
                <div className="hidden sm:block min-w-0">
                  <div className="text-xs font-semibold text-[#17243A] leading-none truncate max-w-[120px]">
                    {user.full_name}
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-[#7893AC] mt-0.5">
                    {user.role}
                  </div>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white border border-[#DCE5EA] rounded-xl shadow-lg p-3 z-40 space-y-2.5 text-xs">
                  <div className="pb-2 border-b border-[#DCE5EA]">
                    <div className="font-bold text-[#17243A]">{user.full_name}</div>
                    <div className="text-[#7893AC] font-mono-tabular">{user.external_id}</div>
                    <div className="text-[#52657D]">{user.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[#9E2A2B] font-semibold hover:bg-[#FDF2F2]"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out / Switch Role</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* VIEWPORT */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>

      {/* HELP MODAL */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 bg-[#17243A]/45 flex items-center justify-center p-4">
          <div className="bg-white border border-[#DCE5EA] rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="font-display text-lg font-bold text-[#17243A]">
                TIXO Campus Workflow Guide
              </h3>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="p-1 text-[#7893AC] hover:text-[#17243A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs text-[#52657D] leading-relaxed">
              <p>
                <strong className="text-[#17243A]">1. Lifecycle:</strong> Every submitted report receives a
                sequential ID (<span className="font-mono-tabular">TIXO-YYYY-XXXX</span>) and progresses
                through <strong>OPEN → ASSIGNED → IN PROGRESS → RESOLVED</strong>.
              </p>
              <p>
                <strong className="text-[#17243A]">2. Role Permissions:</strong> Students and Faculty can
                only access their own tickets. Technicians only see tickets assigned to them and must enter
                a mandatory resolution note to resolve. Admins oversee all tickets, assign technicians, and
                review reopening requests.
              </p>
              <p>
                <strong className="text-[#17243A]">3. AI & Email Transparency:</strong> When a Gemini API
                key is configured on the server, AI features use Gemini 4 Hydrogen; otherwise TIXO runs a
                transparent local rule-based analyzer. Development-only OTP previews are shown when SMTP
                delivery is not configured.
              </p>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#17243A] text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
