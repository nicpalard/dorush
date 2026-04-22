// Éclair décoratif blanc/cyan façon bordure des cards event SpeedRush.
// À placer en position absolute sur les coins d'un panel hero.

export function Lightning({
  className = '',
  flipH = false,
  flipV = false,
}: {
  className?: string
  flipH?: boolean
  flipV?: boolean
}) {
  const transform = `scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})`
  return (
    <svg
      viewBox="0 0 120 120"
      className={className}
      aria-hidden
      style={{ transform }}
    >
      <defs>
        <filter id="lightning-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <linearGradient id="lightning-fill" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#e6fff4" />
          <stop offset="50%" stopColor="#b9ffe0" />
          <stop offset="100%" stopColor="#5cecb3" />
        </linearGradient>
      </defs>
      <g
        fill="url(#lightning-fill)"
        stroke="#2be3b8"
        strokeWidth="1"
        strokeLinejoin="round"
        filter="url(#lightning-glow)"
      >
        {/* Forme d'éclair jaggé façon event splash */}
        <path d="M10 10 L38 22 L20 34 L52 42 L30 60 L62 58 L42 88 L78 70 L66 98 L98 82 L88 108 L118 92 L92 118 L78 102 L88 80 L58 88 L74 64 L44 66 L58 46 L28 42 L42 26 L14 22 Z" />
      </g>
    </svg>
  )
}
