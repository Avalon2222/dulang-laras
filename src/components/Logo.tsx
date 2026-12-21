/** The mark: a tudung saji (food cover) on a dulang tray, with a sprig of steam. */
export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="20" fill="currentColor" />
      <g fill="none" stroke="var(--mark-ink, #f7f2e7)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 25.5a10 10 0 0 1 20 0" />
        <path d="M7.5 25.5h25" />
        <path d="M12 29h16" />
        <path d="M20 15.5v-2.2" />
        <path d="M20 10.5c-1.6-1.4 1.6-2.4 0-4" stroke="var(--mark-accent, #e2a93b)" />
      </g>
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <Mark />
      <span className="logo-text">
        <b>Dulang Laras</b>
        <small>Catering</small>
      </span>
    </span>
  );
}
