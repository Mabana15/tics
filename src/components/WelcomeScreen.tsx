import React, { useState } from 'react';
import { GraduationCap, BookOpenCheck, Wrench, ShieldCheck, ArrowRight, Building2 } from 'lucide-react';
import { UserRole } from '../types';
import { TixoLogo } from './TixoLogo';

interface WelcomeScreenProps {
  onSelectRole: (role: UserRole) => void;
}

const ROLE_CARDS: Array<{
  role: UserRole;
  title: string;
  subtitle: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    role: 'student',
    title: 'Student',
    subtitle: 'Registration ID Sign In',
    description: 'Report lab, classroom, Wi-Fi, or facility issues and track live resolution milestones.',
    icon: GraduationCap,
  },
  {
    role: 'teacher',
    title: 'Teacher / Staff',
    subtitle: 'Faculty / Employee ID',
    description: 'Log instructional equipment issues, monitor department reports, and verify fixes.',
    icon: BookOpenCheck,
  },
  {
    role: 'technician',
    title: 'Technician',
    subtitle: 'Technician ID',
    description: 'Manage assigned campus tickets on a 3-stage Kanban board and document resolutions.',
    icon: Wrench,
  },
  {
    role: 'admin',
    title: 'Admin',
    subtitle: 'Operations Console',
    description: 'Triage campus reports, assign technicians, review reopen requests, and inspect trends.',
    icon: ShieldCheck,
  },
];

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onSelectRole }) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [imageError, setImageError] = useState(false);

  const selectedMeta = ROLE_CARDS.find((c) => c.role === selectedRole) || ROLE_CARDS[0];

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#17243A] flex flex-col lg:flex-row items-stretch">
      {/* LEFT BRAND & CAMPUS VISUAL PANEL */}
      <div className="lg:w-[46%] bg-[#17243A] text-[#F7F8FA] p-8 sm:p-12 lg:p-14 flex flex-col justify-between gap-10">
        <div>
          <TixoLogo light showTagline />
          <div className="mt-10 max-w-md">
            <p className="text-xs font-medium tracking-[0.14em] uppercase text-[#B8AEDB]">
              Smart Campus & Lab Resource Issue Tracker
            </p>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight leading-[1.15] text-[#F7F8FA] [text-wrap:balance]">
              Every campus issue routed, verified, and resolved with clarity.
            </h1>
            <p className="mt-4 text-sm sm:text-[15px] leading-relaxed text-[#DCE5EA]/85">
              One unified platform connecting students, faculty, campus technicians, and operations
              administrators with location-aware duplicate prevention and structured ticket histories.
            </p>
          </div>
        </div>

        {/* Minimal campus architectural visual */}
        <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#1F304C]">
          {!imageError ? (
            <img
              src="/src/assets/images/campus_lab_hero_1795698190963.jpg"
              alt="Modern university engineering and innovation campus building"
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="w-full h-56 sm:h-64 object-cover"
            />
          ) : (
            <div className="w-full h-56 sm:h-64 flex flex-col items-center justify-center bg-[#1F304C] text-[#DCE5EA] p-6">
              <Building2 className="w-10 h-10 text-[#7893AC] mb-2" />
              <span className="text-sm font-medium">Innovation Block & Campus Engineering Labs</span>
            </div>
          )}
          <div className="px-5 py-3.5 bg-[#121D30]/95 border-t border-white/10 flex items-center justify-between text-xs text-[#DCE5EA]">
            <span>Innovation Block · Science Wing · Library · Annex</span>
            <span className="font-mono-tabular text-[#B8AEDB]">4-Stage Lifecycle</span>
          </div>
        </div>
      </div>

      {/* RIGHT ROLE SELECTION PANEL */}
      <div className="lg:w-[54%] p-8 sm:p-12 lg:p-16 flex flex-col justify-center">
        <div className="max-w-xl w-full mx-auto">
          <div className="mb-8">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#17243A]">
              Select your campus role
            </h2>
            <p className="mt-2 text-sm text-[#7893AC]">
              Choose your portal to sign in or activate an authorized college account.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" role="radiogroup" aria-label="Campus Roles">
            {ROLE_CARDS.map((card) => {
              const Icon = card.icon;
              const isSelected = selectedRole === card.role;
              return (
                <button
                  key={card.role}
                  type="button"
                  onClick={() => setSelectedRole(card.role)}
                  onDoubleClick={() => onSelectRole(card.role)}
                  aria-checked={isSelected}
                  role="radio"
                  className={`group text-left p-5 rounded-xl border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17243A] ${
                    isSelected
                      ? 'bg-white border-[#17243A] shadow-sm ring-1 ring-[#17243A]'
                      : 'bg-white border-[#DCE5EA] hover:border-[#7893AC] hover:-translate-y-0.5'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'bg-[#17243A] text-[#F7F8FA]'
                          : 'bg-[#F7F8FA] text-[#17243A] border border-[#DCE5EA] group-hover:border-[#7893AC]'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span
                      className={`text-[11px] font-medium ${
                        isSelected ? 'text-[#263F37]' : 'text-[#7893AC]'
                      }`}
                    >
                      {isSelected ? 'Selected' : card.subtitle}
                    </span>
                  </div>

                  <h3 className="mt-4 font-display text-lg font-bold text-[#17243A]">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#52657D]">
                    {card.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-6 border-t border-[#DCE5EA]">
            <div className="text-xs text-[#52657D]">
              Continuing to <span className="font-semibold text-[#17243A]">{selectedMeta.title}</span> authentication
            </div>
            <button
              type="button"
              onClick={() => onSelectRole(selectedRole)}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#17243A] text-[#F7F8FA] text-sm font-semibold hover:bg-[#223554] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#17243A]"
            >
              <span>Continue as {selectedMeta.title}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
