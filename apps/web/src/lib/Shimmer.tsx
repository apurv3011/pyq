import type { CSSProperties, ElementType } from 'react';

/**
 * Text that shimmers in a wave: each letter in turn lifts, tilts and brightens.
 * Plain CSS (see .shw in app.css), so it needs no animation library.
 */
export function TextShimmerWave({ children, as: C = 'p', className, duration = 1, spread = 1, baseColor, shimmerColor, style }: {
  children: string; as?: ElementType; className?: string; duration?: number; spread?: number;
  baseColor?: string; shimmerColor?: string; style?: CSSProperties;
}) {
  const chars = [...children];
  // the wave takes `duration`, then every letter rests for a moment before the next pass
  const rest = (chars.length * 0.05) / spread;
  const vars = {
    ...style,
    '--shw-cycle': `${duration + rest}s`,
    ...(baseColor ? { '--shw-base': baseColor } : {}),
    ...(shimmerColor ? { '--shw-hi': shimmerColor } : {}),
  } as CSSProperties;
  return (
    <C className={'shw' + (className ? ' ' + className : '')} style={vars} role="status" aria-label={children}>
      {chars.map((ch, i) => (
        <span key={i} aria-hidden="true" style={{ animationDelay: `${(i * duration) / spread / chars.length}s` }}>{ch}</span>
      ))}
    </C>
  );
}

/** The app's loading line. */
export const Loading = ({ text = 'Loading…', className, as }: { text?: string; className?: string; as?: ElementType }) =>
  <TextShimmerWave as={as} className={'loading' + (className ? ' ' + className : '')}>{text}</TextShimmerWave>;
