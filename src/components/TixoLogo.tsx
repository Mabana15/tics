import React from 'react';

interface TixoLogoProps {
  compact?: boolean;
  showTagline?: boolean;
  light?: boolean;
}

export const TixoLogo: React.FC<TixoLogoProps> = ({
  compact = false,
  showTagline = false,
  light = false,
}) => {
  const primaryFill = light ? '#F7F8FA' : '#17243A';
  const accentFill = light ? '#B8AEDB' : '#7893AC';
  const notchFill = light ? '#17243A' : '#F7F8FA';

  return (
    <div className="inline-flex items-center gap-3 select-none">
      <svg
        width={compact ? 32 : 38}
        height={compact ? 32 : 38}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M5 10C5 8.34315 6.34315 7 8 7H32C33.6569 7 35 8.34315 35 10V15.5C33.067 15.5 31.5 17.067 31.5 19C31.5 20.933 33.067 22.5 35 22.5V30C35 31.6569 33.6569 33 32 33H8C6.34315 33 5 31.6569 5 30V22.5C6.933 22.5 8.5 20.933 8.5 19C8.5 17.067 6.933 15.5 5 15.5V10Z"
          fill={primaryFill}
        />
        <rect x="13" y="13.5" width="14" height="2.7" rx="1.35" fill={notchFill} />
        <rect x="18.65" y="15" width="2.7" height="11.5" rx="1.35" fill={accentFill} />
        <circle cx="20" cy="28" r="1.4" fill={notchFill} />
      </svg>

      {!compact && (
        <div className="min-w-0">
          <div
            className={`font-display text-xl font-extrabold tracking-tight leading-none whitespace-nowrap ${
              light ? 'text-[#F7F8FA]' : 'text-[#17243A]'
            }`}
          >
            TIXO
          </div>
          {showTagline && (
            <div
              className={`mt-1 text-[10px] font-semibold tracking-[0.16em] uppercase whitespace-nowrap ${
                light ? 'text-[#DCE5EA]/85' : 'text-[#7893AC]'
              }`}
            >
              RAISE IT. TRACK IT. RESOLVE IT.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
