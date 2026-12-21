/** The Expunction AI logo: an arrow making the first move, inside a circle, beside the wordmark. Colors come from CSS (currentColor). */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="20" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M15 29 L29 15 M19 15 H29 V25" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo-lockup">
      <LogoMark size={size} />
      <span className="logo-word">
        Expunction <span className="logo-ai">AI</span>
      </span>
    </span>
  );
}
