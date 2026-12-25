"use client";

import { animate, useMotionValue, useReducedMotion, useTransform, motion } from "framer-motion";
import { useEffect, type ReactNode } from "react";

interface Props {
  /** 0 to 1 */
  progress: number;
  size?: number;
  stroke?: number;
  label: string;
  children?: ReactNode;
}

/** Circular progress ring used by every Pomodoro timer. */
export function ProgressRing({ progress, size = 220, stroke = 12, label, children }: Props) {
  const reduce = useReducedMotion();
  const clamped = Math.min(1, Math.max(0, progress));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const value = useMotionValue(reduce ? clamped : 0);
  const offset = useTransform(value, (v) => circumference * (1 - v));

  useEffect(() => {
    if (reduce) {
      value.set(clamped);
      return;
    }
    const controls = animate(value, clamped, { duration: 1.4, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [clamped, reduce, value]);

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
      className="relative grid place-items-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-amber)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          style={{ strokeDashoffset: offset }}
        />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">{children}</div>
    </div>
  );
}
