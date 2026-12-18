export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M6 26 L16 6 L26 26 Z" fill="#2456dc" />
      <path d="M16 6 L26 26 L16 20 Z" fill="#17357a" />
    </svg>
  );
}

export function BerlinArt() {
  return (
    <svg className="hero-art" viewBox="0 0 1120 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="sky" x1="0" x2="1">
          <stop offset="0" stopColor="#d7e6f8" />
          <stop offset="0.55" stopColor="#9ebef0" />
          <stop offset="1" stopColor="#2456dc" />
        </linearGradient>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="3" />
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncA type="linear" slope="0.08" />
          </feComponentTransfer>
        </filter>
      </defs>
      <rect width="1120" height="320" fill="url(#sky)" />
      <ellipse cx="860" cy="78" rx="34" ry="34" fill="#f2b14a" />
      <g fill="#ffffff" opacity="0.9">
        <ellipse cx="760" cy="64" rx="46" ry="16" />
        <ellipse cx="800" cy="60" rx="28" ry="14" />
        <ellipse cx="980" cy="92" rx="40" ry="14" />
      </g>
      <path d="M0 168 H1120" stroke="#8eafdf" strokeWidth="8" opacity="0.45" />
      <g fill="#1e3f86">
        <path d="M620 150 l40 18 v70 h-80 v-70 z" opacity="0.55" />
        <path d="M700 138 l70 24 v76 h-120 v-70 z" opacity="0.7" />
        <path d="M820 126 l90 28 v84 h-150 v-78 z" />
      </g>
      <g fill="#16356f">
        <rect x="250" y="176" width="18" height="46" />
        <rect x="290" y="168" width="16" height="54" />
        <rect x="430" y="160" width="22" height="62" />
        <rect x="470" y="172" width="14" height="50" />
      </g>
      <g>
        <rect x="930" y="150" width="70" height="78" rx="8" fill="#1a3f8a" />
        <path d="M930 150 Q965 118 1000 150" fill="#214e9e" />
        <rect x="954" y="188" width="22" height="40" fill="#d7e6f8" />
      </g>
      <g fill="#10284f">
        <rect x="748" y="92" width="6" height="120" />
        <circle cx="751" cy="78" r="16" />
        <rect x="736" y="96" width="30" height="6" />
      </g>
      <path d="M40 250 H1080" stroke="#1d4ed8" strokeWidth="10" />
      <g>
        <rect x="180" y="236" width="70" height="16" rx="4" fill="#f2c14d" />
        <rect x="188" y="240" width="10" height="8" fill="#17357a" />
        <rect x="204" y="240" width="10" height="8" fill="#17357a" />
        <circle cx="196" cy="254" r="4" fill="#17243e" />
        <circle cx="236" cy="254" r="4" fill="#17243e" />
      </g>
      <rect width="1120" height="320" filter="url(#grain)" />
    </svg>
  );
}
