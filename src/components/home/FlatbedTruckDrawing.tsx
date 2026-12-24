export function FlatbedTruckDrawing() {
  return (
    <svg
      viewBox="0 0 1000 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Line drawing of a flatbed tow truck in side profile"
    >
      <g
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
        strokeLinejoin="miter"
        opacity="0.7"
      >
        {/* Road and measurement ticks */}
        <line x1="40" y1="202" x2="960" y2="202" />
        <line x1="40" y1="196" x2="40" y2="208" />
        <line x1="960" y1="196" x2="960" y2="208" />
        <line x1="250" y1="212" x2="870" y2="212" strokeDasharray="3 6" opacity="0.5" />
        <line x1="250" y1="206" x2="250" y2="218" opacity="0.5" />
        <line x1="870" y1="206" x2="870" y2="218" opacity="0.5" />

        {/* Flatbed deck and side rail */}
        <path d="M250 142 H722 V154 H250 Z" />
        <line x1="262" y1="134" x2="262" y2="142" />
        <line x1="710" y1="134" x2="710" y2="142" />
        <line x1="262" y1="134" x2="710" y2="134" opacity="0.45" />

        {/* Rear loading ramp */}
        <path d="M250 154 L206 194" />
        <line x1="220" y1="170" x2="240" y2="154" opacity="0.5" />

        {/* Cab and bonnet */}
        <path d="M722 154 V92 H774 L806 128 H884 V154 Z" />
        <path d="M778 100 L798 128 H818" opacity="0.6" />
        <line x1="812" y1="92" x2="812" y2="62" opacity="0.6" />
        <rect x="804" y="58" width="16" height="4" />
        <line x1="884" y1="140" x2="896" y2="140" />
        <rect x="892" y="132" width="8" height="8" />

        {/* Chassis and wheel arches */}
        <line x1="250" y1="166" x2="884" y2="166" opacity="0.55" />
        <path d="M306 202 A28 28 0 0 1 362 202" />
        <path d="M374 202 A28 28 0 0 1 430 202" />
        <path d="M768 202 A28 28 0 0 1 824 202" />

        {/* Wheels */}
        <circle cx="334" cy="186" r="20" />
        <circle cx="334" cy="186" r="7" />
        <circle cx="402" cy="186" r="20" />
        <circle cx="402" cy="186" r="7" />
        <circle cx="796" cy="186" r="20" />
        <circle cx="796" cy="186" r="7" />

        {/* Tie-down points */}
        <rect x="300" y="130" width="8" height="4" opacity="0.6" />
        <rect x="480" y="130" width="8" height="4" opacity="0.6" />
        <rect x="660" y="130" width="8" height="4" opacity="0.6" />
      </g>

      {/* Orange route markers */}
      <g fill="var(--color-orange)">
        <rect x="246" y="198" width="8" height="8" />
        <rect x="496" y="62" width="8" height="8" />
        <rect x="866" y="198" width="8" height="8" />
      </g>
    </svg>
  );
}
