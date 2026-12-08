import { useId } from "react";

/** Logo CEREALIS AI : épi doré + feuilles émeraude. */
export function LogoMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#178B51" />
          <stop offset="1" stopColor="#39E879" />
        </linearGradient>
        <linearGradient id={`w${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#B98A22" />
          <stop offset="1" stopColor="#F3D27A" />
        </linearGradient>
      </defs>
      <path d="M30 56c0-12 1-26 3-40" stroke={`url(#w${id})`} strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <g fill={`url(#w${id})`}>
        <ellipse cx="27.5" cy="23" rx="3.4" ry="6.6" transform="rotate(-28 27.5 23)" />
        <ellipse cx="37.5" cy="21" rx="3.4" ry="6.6" transform="rotate(28 37.5 21)" />
        <ellipse cx="27" cy="33" rx="3.4" ry="6.6" transform="rotate(-28 27 33)" />
        <ellipse cx="36.5" cy="31" rx="3.4" ry="6.6" transform="rotate(28 36.5 31)" />
        <ellipse cx="33.5" cy="12" rx="3" ry="6" transform="rotate(8 33.5 12)" />
      </g>
      <path d="M30 50c-8-2-14-8-15-17 8 1 14 6 15 17z" fill={`url(#g${id})`} />
      <path d="M31 46c7-1 13-6 15-14-8 0-13 5-15 14z" fill={`url(#g${id})`} opacity="0.85" />
    </svg>
  );
}

/** Gerbe de blé dorée (hero). */
export function WheatSheaf({ size = 96, className = "" }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  const ear = (dx: number, rot: number, scale = 1) => (
    <g transform={`translate(${dx} 0) rotate(${rot} 60 112) scale(${scale})`} fill={`url(#gold${id})`}>
      <path d="M60 112 C60 90 60 64 61 30" stroke={`url(#gold${id})`} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <ellipse cx={55} cy={40 + i * 11} rx="4.2" ry="8.2" transform={`rotate(-30 55 ${40 + i * 11})`} />
          <ellipse cx={66.5} cy={37 + i * 11} rx="4.2" ry="8.2" transform={`rotate(30 66.5 ${37 + i * 11})`} />
        </g>
      ))}
      <ellipse cx="61.5" cy="27" rx="3.6" ry="7.4" transform="rotate(6 61.5 27)" />
      <path d="M58 28 L52 8 M64 26 L70 7 M55 40 L44 24 M67 36 L78 21" stroke="#F3D27A" strokeWidth="0.9" opacity="0.7" />
    </g>
  );
  return (
    <svg viewBox="0 0 120 130" width={size} height={size * 1.08} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`gold${id}`} x1="0" y1="1" x2="0.3" y2="0">
          <stop offset="0" stopColor="#9C6F14" />
          <stop offset="0.55" stopColor="#E9BC4D" />
          <stop offset="1" stopColor="#FBE3A0" />
        </linearGradient>
        <radialGradient id={`halo${id}`} cx="0.5" cy="0.45" r="0.55">
          <stop offset="0" stopColor="#E9BC4D" stopOpacity="0.28" />
          <stop offset="1" stopColor="#E9BC4D" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="60" cy="58" r="56" fill={`url(#halo${id})`} />
      {ear(-18, -16, 0.95)}
      {ear(18, 16, 0.95)}
      {ear(0, 0, 1)}
      <path d="M48 116 Q60 108 72 116" stroke="#B98A22" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Illustration végétale discrète (carte Insights). */
export function WheatIllustration({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 160 220" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`il${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#B98A22" stopOpacity="0" />
          <stop offset="0.4" stopColor="#B98A22" stopOpacity="0.55" />
          <stop offset="1" stopColor="#F3D27A" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      {[
        { x: 70, r: -8, s: 1 },
        { x: 105, r: 10, s: 0.85 },
        { x: 40, r: -18, s: 0.75 },
      ].map(({ x, r, s }, k) => (
        <g key={k} transform={`translate(${x} 0) rotate(${r} 0 220) scale(${s})`} fill={`url(#il${id})`}>
          <path d="M0 220 C0 170 2 120 6 70" stroke={`url(#il${id})`} strokeWidth="2.2" fill="none" />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <g key={i}>
              <ellipse cx={-3} cy={78 + i * 13} rx="4.5" ry="9" transform={`rotate(-28 -3 ${78 + i * 13})`} />
              <ellipse cx={10} cy={74 + i * 13} rx="4.5" ry="9" transform={`rotate(28 10 ${74 + i * 13})`} />
            </g>
          ))}
          <ellipse cx="6" cy="62" rx="4" ry="9" />
        </g>
      ))}
    </svg>
  );
}
