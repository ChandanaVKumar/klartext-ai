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
      </defs>
      <rect width="1120" height="320" fill="url(#sky)" />
      <ellipse cx="860" cy="78" rx="34" ry="34" fill="#f2b14a" />
      <g fill="#fff" opacity="0.9">
        <ellipse cx="760" cy="64" rx="46" ry="16" />
        <ellipse cx="980" cy="92" rx="40" ry="14" />
      </g>
      <g fill="#1e3f86">
        <path d="M700 138 l70 24 v76 h-120 v-70 z" opacity="0.75" />
        <path d="M820 126 l90 28 v84 h-150 v-78 z" />
      </g>
      <g fill="#10284f">
        <rect x="748" y="92" width="6" height="120" />
        <circle cx="751" cy="78" r="16" />
        <rect x="736" y="96" width="30" height="6" />
      </g>
      <g>
        <rect x="930" y="150" width="70" height="78" rx="8" fill="#1a3f8a" />
        <path d="M930 150 Q965 118 1000 150" fill="#214e9e" />
      </g>
      <path d="M40 250 H1080" stroke="#1d4ed8" strokeWidth="10" />
      <rect x="180" y="236" width="70" height="16" rx="4" fill="#f2c14d" />
    </svg>
  );
}
