import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  UserPlus,
  ShieldAlert,
  Info,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import { User, UserRole } from '../types';
import { TixoLogo } from './TixoLogo';

interface AuthScreenProps {
  role: UserRole;
  onBackToWelcome: () => void;
  onChangeRole: (role: UserRole) => void;
  onAuthenticated: (user: User, token: string) => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

interface DemoAccountInfo {
  external_id: string;
  role: UserRole;
  full_name: string;
  email: string;
  department: string;
}

const ROLE_META: Record<
  UserRole,
  {
    title: string;
    idLabel: string;
    idPlaceholder: string;
    welcomeMessage: string;
    canRegister: boolean;
    provisioningNote?: string;
  }
> = {
  student: {
    title: 'Student',
    idLabel: 'College Registration Number',
    idPlaceholder: 'e.g. STU-2026-101',
    welcomeMessage:
      'Report classroom, laboratory, or Wi-Fi issues and follow every repair step from submission to sign-off.',
    canRegister: true,
  },
  teacher: {
    title: 'Teacher / Staff',
    idLabel: 'Faculty / Employee ID',
    idPlaceholder: 'e.g. FAC-2026-042',
    welcomeMessage:
      'Keep lecture halls and department labs ready with direct issue escalation and departmental visibility.',
    canRegister: true,
  },
  technician: {
    title: 'Technician',
    idLabel: 'Technician ID',
    idPlaceholder: 'e.g. TECH-2026-001',
    welcomeMessage:
      'Review assigned work orders, update diagnostic progress on your Kanban board, and record verified resolutions.',
    canRegister: false,
    provisioningNote: 'Technician accounts are provisioned exclusively by Campus Administrators.',
  },
  admin: {
    title: 'Admin',
    idLabel: 'Admin ID',
    idPlaceholder: 'e.g. ADM-2026-001',
    welcomeMessage:
      'Oversee campus operations, assign technicians based on live workload, and surface recurring infrastructure hotspots.',
    canRegister: false,
    provisioningNote: 'Admin accounts are provisioned securely and cannot be created via public registration.',
  },
};

export const AuthScreen: React.FC<AuthScreenProps> = ({
  role,
  onBackToWelcome,
  onChangeRole,
  onAuthenticated,
}) => {
  const meta = ROLE_META[role];
  const [mode, setMode] = useState<AuthMode>('login');

  // Login state
  const [externalId, setExternalId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  // Shared feedback
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Demo accounts helper
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountInfo[]>([]);
  const [openRecords, setOpenRecords] = useState<DemoAccountInfo[]>([]);

  // Registration 6-step state (Step 1: ID+Email -> Step 2: Validate -> Step 3: OTP -> Step 4: Profile -> Step 5: Password -> Step 6: Activated)
  const [regStep, setRegStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [regId, setRegId] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regOtp, setRegOtp] = useState('');
  const [regDevOtp, setRegDevOtp] = useState<string | null>(null);
  const [regEmailDelivered, setRegEmailDelivered] = useState(false);
  const [regName, setRegName] = useState('');
  const [regDept, setRegDept] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Forgot password state
  const [forgotStep, setForgotStep] = useState<'request' | 'verify' | 'assist'>('request');
  const [forgotId, setForgotId] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotDevOtp, setForgotDevOtp] = useState<string | null>(null);
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [assistReason, setAssistReason] = useState('');

  useEffect(() => {
    setMode('login');
    setError('');
    setSuccessMsg('');
    setRegStep(1);
    setForgotStep('request');
    apiFetch<{ demoAccounts: DemoAccountInfo[]; availableRegistrationRecords: DemoAccountInfo[] }>(
      '/api/auth/demo-accounts'
    )
      .then((res) => {
        setDemoAccounts(res.demoAccounts || []);
        setOpenRecords(res.availableRegistrationRecords || []);
      })
      .catch(() => {});
  }, [role]);

  const roleDemos = demoAccounts.filter((d) => d.role === role);
  const roleOpenRecords = openRecords.filter((r) => r.role === role);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ externalId, password, role, rememberMe }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoQuickSignIn = async (demoId: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ externalId: demoId, role }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegValidateAndSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        verifiedRecord: { external_id: string; full_name: string; email: string; department: string };
        emailDelivered: boolean;
        devOtpPreview?: string;
        message: string;
      }>('/api/auth/register/request-otp', {
        method: 'POST',
        body: JSON.stringify({ externalId: regId, email: regEmail, role }),
      });
      setRegName(res.verifiedRecord.full_name);
      setRegDept(res.verifiedRecord.department);
      setRegEmailDelivered(res.emailDelivered);
      setRegDevOtp(res.devOtpPreview || null);
      setSuccessMsg(res.message);
      setRegStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiFetch('/api/auth/register/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ externalId: regId, otp: regOtp }),
      });
      setSuccessMsg('Email verified. Confirm your profile details.');
      setRegStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/register/complete', {
        method: 'POST',
        body: JSON.stringify({
          externalId: regId,
          role,
          fullName: regName,
          department: regDept,
          phone: regPhone,
          password: regPassword,
        }),
      });
      setRegStep(6);
      setAuthToken(res.token);
      setTimeout(() => {
        onAuthenticated(res.user, res.token);
      }, 650);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account activation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ emailDelivered: boolean; devOtpPreview?: string; message: string }>(
        '/api/auth/forgot/request-otp',
        {
          method: 'POST',
          body: JSON.stringify({ externalId: forgotId, email: forgotEmail, role }),
        }
      );
      setForgotDevOtp(res.devOtpPreview || null);
      setSuccessMsg(res.message);
      setForgotStep('verify');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initiate password recovery.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot/reset', {
        method: 'POST',
        body: JSON.stringify({
          externalId: forgotId,
          otp: forgotOtp,
          newPassword: forgotNewPassword,
        }),
      });
      setSuccessMsg(res.message);
      setMode('login');
      setExternalId(forgotId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminAssist = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot/admin-assist', {
        method: 'POST',
        body: JSON.stringify({
          externalId: forgotId,
          email: forgotEmail,
          role,
          reason: assistReason,
        }),
      });
      setSuccessMsg(res.message);
      setAssistReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit assistance request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#17243A] flex flex-col lg:flex-row items-stretch">
      {/* LEFT BRANDING & ROLE CONTEXT */}
      <div className="lg:w-[44%] bg-[#17243A] text-[#F7F8FA] p-8 sm:p-12 lg:p-14 flex flex-col justify-between gap-8">
        <div>
          <button
            type="button"
            onClick={onBackToWelcome}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#DCE5EA] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Roles</span>
          </button>

          <div className="mt-8">
            <TixoLogo light showTagline />
          </div>

          <div className="mt-10 max-w-md">
            <div className="text-xs font-semibold uppercase tracking-[0.14em] text-[#B8AEDB]">
              {meta.title} Portal
            </div>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
              Welcome to TIXO {meta.title} Workspace
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#DCE5EA]/85">{meta.welcomeMessage}</p>

            {meta.provisioningNote && (
              <div className="mt-6 p-4 rounded-lg bg-white/5 border border-white/10 text-xs text-[#DCE5EA] leading-relaxed">
                {meta.provisioningNote}
              </div>
            )}
          </div>
        </div>

        {/* Role Switcher Footer */}
        <div className="pt-6 border-t border-white/10">
          <div className="text-[11px] text-[#7893AC] mb-2.5">Switch authentication portal</div>
          <div className="flex flex-wrap gap-2">
            {(['student', 'teacher', 'technician', 'admin'] as UserRole[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onChangeRole(r)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  r === role
                    ? 'bg-[#F7F8FA] text-[#17243A]'
                    : 'bg-white/5 text-[#DCE5EA] hover:bg-white/10'
                }`}
              >
                {ROLE_META[r].title}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* RIGHT AUTHENTICATION FORM PANEL */}
      <div className="lg:w-[56%] p-8 sm:p-12 lg:p-16 flex flex-col justify-center">
        <div className="max-w-md w-full mx-auto">
          {/* Feedback Banners */}
          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-[#FDF2F2] border border-[#F5C2C2] text-xs text-[#8C1D18] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {successMsg && (
            <div className="mb-5 p-3.5 rounded-lg bg-[#EFF6F3] border border-[#B8D4C7] text-xs text-[#263F37] flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* LOGIN FORM */}
          {mode === 'login' && (
            <div>
              <h2 className="font-display text-2xl font-bold text-[#17243A]">
                Sign in as {meta.title}
              </h2>
              <p className="mt-1.5 text-sm text-[#7893AC]">
                Enter your {meta.idLabel.toLowerCase()} and password to continue.
              </p>

              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="login-id" className="block text-xs font-semibold text-[#17243A] mb-1.5">
                    {meta.idLabel}
                  </label>
                  <input
                    id="login-id"
                    type="text"
                    required
                    value={externalId}
                    onChange={(e) => setExternalId(e.target.value)}
                    placeholder={meta.idPlaceholder}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm text-[#17243A] font-mono-tabular focus:outline-none focus:border-[#17243A]"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold text-[#17243A] mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 pr-10 rounded-lg bg-white border border-[#DCE5EA] text-sm text-[#17243A] focus:outline-none focus:border-[#17243A]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7893AC] hover:text-[#17243A]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <label className="inline-flex items-center gap-2 text-[#52657D] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-[#DCE5EA] text-[#17243A] focus:ring-[#17243A]"
                    />
                    <span>Remember me (7-day session)</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setForgotStep('request');
                      setError('');
                      setSuccessMsg('');
                    }}
                    className="font-semibold text-[#17243A] hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#17243A] text-white text-sm font-semibold hover:bg-[#223554] disabled:opacity-60 transition-colors"
                >
                  {loading ? 'Verifying credentials...' : `Sign In to ${meta.title} Dashboard`}
                </button>
              </form>

              {meta.canRegister && (
                <div className="mt-5 pt-5 border-t border-[#DCE5EA] flex items-center justify-between text-xs">
                  <span className="text-[#52657D]">New to campus TIXO?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setRegStep(1);
                      setError('');
                      setSuccessMsg('');
                    }}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#17243A] hover:underline"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Create {meta.title} Account</span>
                  </button>
                </div>
              )}

              {/* Clearly labelled Development Demo Accounts */}
              {roleDemos.length > 0 && (
                <div className="mt-6 p-4 rounded-xl bg-white border border-[#DCE5EA]">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold text-[#17243A]">
                      Development Demo Accounts
                    </span>
                    <span className="text-[11px] text-[#7893AC]">Local Evaluation Only</span>
                  </div>
                  <p className="text-[11px] text-[#52657D] mb-3">
                    These seeded accounts are for local demonstration and are not real college accounts.
                  </p>
                  <div className="space-y-2">
                    {roleDemos.map((acc) => (
                      <div
                        key={acc.external_id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#F7F8FA] border border-[#DCE5EA]"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#17243A] truncate">
                            {acc.full_name}
                          </div>
                          <div className="text-[11px] text-[#7893AC] font-mono-tabular truncate">
                            {acc.external_id} · {acc.department}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => handleDemoQuickSignIn(acc.external_id)}
                          className="px-3 py-1.5 rounded-md bg-[#17243A] text-white text-xs font-medium hover:bg-[#223554] whitespace-nowrap shrink-0"
                        >
                          Demo Sign In
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* REGISTRATION WIZARD (STUDENT & TEACHER ONLY) */}
          {mode === 'register' && meta.canRegister && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-2xl font-bold text-[#17243A]">
                  Activate {meta.title} Account
                </h2>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-xs font-semibold text-[#7893AC] hover:text-[#17243A]"
                >
                  Back to Login
                </button>
              </div>

              {/* 6-step Progress Indicator */}
              <div className="mb-6 flex items-center justify-between text-[11px] text-[#7893AC] border-b border-[#DCE5EA] pb-3">
                <span className={regStep <= 2 ? 'font-semibold text-[#17243A]' : ''}>1–2. Verify ID</span>
                <span className={regStep === 3 ? 'font-semibold text-[#17243A]' : ''}>3. Email OTP</span>
                <span className={regStep === 4 ? 'font-semibold text-[#17243A]' : ''}>4. Profile</span>
                <span className={regStep >= 5 ? 'font-semibold text-[#17243A]' : ''}>5–6. Activate</span>
              </div>

              {(regStep === 1 || regStep === 2) && (
                <form onSubmit={handleRegValidateAndSendOtp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                      {meta.idLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={regId}
                      onChange={(e) => setRegId(e.target.value)}
                      placeholder={role === 'student' ? 'e.g. STU-2026-205' : 'e.g. FAC-2026-088'}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm font-mono-tabular focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                      Registered College Email
                    </label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@campus.edu"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm focus:outline-none focus:border-[#17243A]"
                    />
                  </div>

                  {roleOpenRecords.length > 0 && (
                    <div className="p-3 rounded-lg bg-white border border-[#DCE5EA] text-[11px] text-[#52657D]">
                      <div className="font-semibold text-[#17243A] mb-1">
                        Authorized Unregistered Records (for testing):
                      </div>
                      {roleOpenRecords.map((rec) => (
                        <button
                          key={rec.external_id}
                          type="button"
                          onClick={() => {
                            setRegId(rec.external_id);
                            setRegEmail(rec.email);
                          }}
                          className="block w-full text-left py-1 hover:text-[#17243A] font-mono-tabular"
                        >
                          {rec.external_id} · {rec.email} ({rec.department})
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#17243A] text-white text-sm font-semibold hover:bg-[#223554] disabled:opacity-60"
                  >
                    {loading ? 'Checking college records...' : 'Validate College ID & Request OTP'}
                  </button>
                </form>
              )}

              {regStep === 3 && (
                <form onSubmit={handleRegVerifyOtp} className="space-y-4">
                  {!regEmailDelivered && regDevOtp && (
                    <div className="p-3.5 rounded-lg bg-[#F3F1FA] border border-[#B8AEDB] text-xs text-[#17243A]">
                      <div className="font-semibold flex items-center gap-1.5">
                        <Info className="w-3.5 h-3.5" />
                        <span>Development-Only OTP Verification</span>
                      </div>
                      <p className="mt-1 text-[#52657D]">
                        External email delivery is not configured in this local build. Use OTP:{' '}
                        <span className="font-mono-tabular font-bold text-[#17243A]">{regDevOtp}</span>
                      </p>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                      6-Digit Verification OTP
                    </label>
                    <input
                      type="text"
                      required
                      value={regOtp}
                      onChange={(e) => setRegOtp(e.target.value)}
                      placeholder="Enter 6-digit OTP"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm font-mono-tabular tracking-widest focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#17243A] text-white text-sm font-semibold hover:bg-[#223554]"
                  >
                    Verify Email OTP
                  </button>
                </form>
              )}

              {(regStep === 4 || regStep === 5) && (
                <form onSubmit={handleRegComplete} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                        Department
                      </label>
                      <input
                        type="text"
                        required
                        value={regDept}
                        onChange={(e) => setRegDept(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm focus:outline-none focus:border-[#17243A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                        Phone (Optional)
                      </label>
                      <input
                        type="text"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+91-..."
                        className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm focus:outline-none focus:border-[#17243A]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                      Create Password (minimum 8 characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#263F37] text-white text-sm font-semibold hover:bg-[#1E332C]"
                  >
                    {loading ? 'Activating Account...' : 'Create Password & Activate Account'}
                  </button>
                </form>
              )}

              {regStep === 6 && (
                <div className="p-6 rounded-xl bg-white border border-[#DCE5EA] text-center">
                  <CheckCircle2 className="w-10 h-10 text-[#263F37] mx-auto mb-3" />
                  <h3 className="font-display text-lg font-bold text-[#17243A]">Account Activated</h3>
                  <p className="mt-1 text-xs text-[#52657D]">
                    Signing you in to your {meta.title} workspace...
                  </p>
                </div>
              )}
            </div>
          )}

          {/* FORGOT PASSWORD & ADMIN ASSISTANCE */}
          {mode === 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-2xl font-bold text-[#17243A]">Account Recovery</h2>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-xs font-semibold text-[#7893AC] hover:text-[#17243A]"
                >
                  Back to Login
                </button>
              </div>

              {forgotStep === 'request' && (
                <form onSubmit={handleForgotRequestOtp} className="space-y-4">
                  <p className="text-xs text-[#52657D]">
                    Verify your {meta.idLabel} and registered college email to receive a reset OTP.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                      {meta.idLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={forgotId}
                      onChange={(e) => setForgotId(e.target.value)}
                      placeholder={meta.idPlaceholder}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                      Registered College Email
                    </label>
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="name@campus.edu"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#17243A] text-white text-sm font-semibold hover:bg-[#223554]"
                  >
                    <KeyRound className="w-4 h-4 inline mr-1.5" />
                    Request Recovery OTP
                  </button>
                  <button
                    type="button"
                    onClick={() => setForgotStep('assist')}
                    className="w-full py-2 text-xs font-semibold text-[#7893AC] hover:text-[#17243A]"
                  >
                    Cannot access college email? Request Admin Assistance
                  </button>
                </form>
              )}

              {forgotStep === 'verify' && (
                <form onSubmit={handleForgotReset} className="space-y-4">
                  {forgotDevOtp && (
                    <div className="p-3.5 rounded-lg bg-[#F3F1FA] border border-[#B8AEDB] text-xs text-[#17243A]">
                      <span className="font-semibold">Development-Only OTP:</span>{' '}
                      <span className="font-mono-tabular font-bold">{forgotDevOtp}</span> (Email delivery not configured)
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1.5">OTP Code</label>
                    <input
                      type="text"
                      required
                      value={forgotOtp}
                      onChange={(e) => setForgotOtp(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#17243A] mb-1.5">
                      New Password (min 8 characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#17243A] text-white text-sm font-semibold"
                  >
                    Reset Password
                  </button>
                </form>
              )}

              {forgotStep === 'assist' && (
                <form onSubmit={handleAdminAssist} className="space-y-4">
                  <div className="p-3 rounded-lg bg-white border border-[#DCE5EA] text-xs text-[#52657D] flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#17243A] shrink-0 mt-0.5" />
                    <span>
                      Submit an Admin Assistance request. Campus Operations will verify your identity and reset access.
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    value={forgotId}
                    onChange={(e) => setForgotId(e.target.value)}
                    placeholder={meta.idPlaceholder}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm font-mono-tabular"
                  />
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="Contact or college email"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm"
                  />
                  <textarea
                    required
                    rows={3}
                    value={assistReason}
                    onChange={(e) => setAssistReason(e.target.value)}
                    placeholder="Explain why email verification failed..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#DCE5EA] text-sm"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#17243A] text-white text-sm font-semibold"
                  >
                    Send Admin Assistance Request
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
