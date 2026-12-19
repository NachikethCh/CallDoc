/**
 * Minimal fixed healthcare background illustration rendered on pure white.
 * Features a flowing stethoscope sweeping around the edges plus subtle heart,
 * pulse waveform, and medical cross motifs at ultra-low opacity.
 */
export default function MedicalBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-white"
    >
      <div
        className="absolute -top-40 -right-40 h-[520px] w-[520px] rounded-full opacity-[0.045]"
        style={{ background: "radial-gradient(circle, #0f766e 0%, transparent 70%)" }}
      />
      <div
        className="absolute -bottom-48 -left-48 h-[560px] w-[560px] rounded-full opacity-[0.035]"
        style={{ background: "radial-gradient(circle, #0369a1 0%, transparent 70%)" }}
      />

      <svg
        className="h-full w-full text-teal-800"
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <g stroke="currentColor" strokeOpacity="0.065" strokeLinecap="round" strokeLinejoin="round">
          <path d="M52 126 C26 172, 26 238, 66 276 C96 304, 128 292, 134 252" strokeWidth="4.5" />
          <path d="M134 252 C140 212, 114 148, 86 118" strokeWidth="4.5" />
          <circle cx="50" cy="122" r="7" fill="currentColor" fillOpacity="0.06" strokeWidth="2.5" />
          <circle cx="84" cy="114" r="7" fill="currentColor" fillOpacity="0.06" strokeWidth="2.5" />

          <path
            d="M84 286 C76 470, 56 680, 152 786 C268 914, 720 842, 1020 828 C1228 818, 1368 770, 1384 612 C1394 508, 1326 426, 1244 432 C1176 438, 1142 496, 1152 558"
            strokeWidth="3.5"
          />

          <path
            d="M96 292 C88 476, 70 672, 162 774 C276 898, 724 828, 1018 814 C1218 804, 1352 760, 1368 614"
            strokeWidth="1.2"
            strokeOpacity="0.045"
          />

          <g transform="translate(1156 594)">
            <circle cx="0" cy="0" r="36" strokeWidth="3.5" fill="currentColor" fillOpacity="0.02" />
            <circle cx="0" cy="0" r="24" strokeWidth="2" />
            <circle cx="0" cy="0" r="7" strokeWidth="2" fill="currentColor" fillOpacity="0.05" />
          </g>
        </g>

        <path
          d="M980 140 L1110 140 L1126 112 L1144 176 L1164 88 L1182 162 L1198 140 L1320 140 L1360 140"
          stroke="currentColor"
          strokeOpacity="0.065"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <g transform="translate(1284 206) rotate(8)" stroke="currentColor" strokeOpacity="0.06" strokeWidth="2.2">
          <path
            d="M34 58 C34 58 6 40 6 20 C6 10 14 4 22 4 C28 4 32 8 34 12 C36 8 40 4 46 4 C54 4 62 10 62 20 C62 40 34 58 34 58 Z"
            fill="currentColor"
            fillOpacity="0.025"
          />
        </g>

        <g transform="translate(122 612) rotate(-10)" stroke="currentColor" strokeOpacity="0.055" strokeWidth="2">
          <path
            d="M24 42 C24 42 4 29 4 15 C4 8 9 3 15 3 C19 3 22 6 24 9 C26 6 29 3 33 3 C39 3 44 8 44 15 C44 29 24 42 24 42 Z"
            fill="currentColor"
            fillOpacity="0.02"
          />
          <path d="M12 20 L18 20 L21 13 L25 27 L28 20 L36 20" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </g>

        <g stroke="currentColor" strokeOpacity="0.055" strokeWidth="2" strokeLinecap="round">
          <path d="M1376 74 v24 M1364 86 h24" />
          <path d="M64 462 v18 M55 471 h18" />
          <path d="M1326 760 v20 M1316 770 h20" />
        </g>

        <g transform="translate(1278 656) rotate(-28)" stroke="currentColor" strokeOpacity="0.05" strokeWidth="1.8">
          <rect x="0" y="0" width="48" height="22" rx="11" />
          <line x1="24" y1="0" x2="24" y2="22" />
        </g>

        <g transform="translate(148 56) rotate(-6)" stroke="currentColor" strokeOpacity="0.045" strokeWidth="1.8">
          <rect x="0" y="6" width="38" height="48" rx="6" />
          <path d="M12 6 v-3 a2 2 0 0 1 2 -2 h10 a2 2 0 0 1 2 2 v3" />
          <line x1="9" y1="22" x2="29" y2="22" />
          <line x1="9" y1="31" x2="29" y2="31" />
          <line x1="9" y1="40" x2="21" y2="40" />
        </g>

        <path
          d="M20 822 L90 822 L102 802 L114 846 L128 790 L142 834 L152 822 L226 822"
          stroke="currentColor"
          strokeOpacity="0.045"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <circle cx="1390" cy="310" r="96" stroke="currentColor" strokeOpacity="0.032" strokeWidth="1.5" />
        <circle cx="48" cy="708" r="78" stroke="currentColor" strokeOpacity="0.03" strokeWidth="1.5" />
      </svg>
    </div>
  );
}
