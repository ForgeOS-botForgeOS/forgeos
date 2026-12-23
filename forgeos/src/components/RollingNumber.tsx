import { useEffect, useRef } from 'react';

/**
 * A number that rolls up or down when it changes, so you see which way it went.
 * Plain CSS on a remounted span: the steppers fire many times a second while
 * held, and this must never queue up behind them.
 */
export function RollingNumber({ value, className = '' }: { value: number; className?: string }) {
  const previous = useRef(value);
  const direction = value === previous.current ? '' : value > previous.current ? 'roll-up' : 'roll-down';
  useEffect(() => { previous.current = value; }, [value]);
  return (
    <span className="inline-block overflow-hidden align-bottom">
      <span key={value} className={`inline-block tabular-nums ${direction} ${className}`}>{value}</span>
    </span>
  );
}
