interface BalisongLogoProps {
  size?: number;
  tone?: 'crimson' | 'dark';
  className?: string;
}

/**
 * Geometric Batangas Balisong emblem with sharp architectural lines.
 */
export default function BalisongLogo({
  size = 32,
  tone = 'crimson',
  className = '',
}: BalisongLogoProps) {
  const bgFill = tone === 'crimson' ? '#B91C1C' : '#161615';
  const grooveStroke = tone === 'crimson' ? '#B91C1C' : '#161615';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="BALISONG Logo"
    >
      {/* Matte architectural badge */}
      <rect x="2" y="2" width="44" height="44" rx="10" fill={bgFill} />
      <rect
        x="2.5"
        y="2.5"
        width="43"
        height="43"
        rx="9.5"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1"
      />

      {/* Faceted central balisong spear blade */}
      <path
        d="M24 7.5L28.4 18L26.1 28H21.9L19.6 18L24 7.5Z"
        fill="#FFFFFF"
        stroke="#FFFFFF"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
      <path d="M24 12V25" stroke={grooveStroke} strokeWidth="1.4" strokeLinecap="round" />

      {/* Left fanned folding handle */}
      <path
        d="M20.4 27.6L11.4 38C10.5 39 11.2 40.5 12.6 40.5H15.2C16 40.5 16.8 40 17.3 39.3L22.4 31L20.4 27.6Z"
        fill="#FFFFFF"
      />

      {/* Right fanned folding handle */}
      <path
        d="M27.6 27.6L36.6 38C37.5 39 36.8 40.5 35.4 40.5H32.8C32 40.5 31.2 40 30.7 39.3L25.6 31L27.6 27.6Z"
        fill="#E7E4DE"
      />

      {/* Twin precision pivot pins */}
      <circle cx="21.3" cy="28.7" r="1.9" fill={bgFill} stroke="#FFFFFF" strokeWidth="1.15" />
      <circle cx="26.7" cy="28.7" r="1.9" fill={bgFill} stroke="#FFFFFF" strokeWidth="1.15" />
    </svg>
  );
}
