import type { ReactNode } from 'react';
import type { HealthStatus } from '@/lib/data/types';

export function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="kx-section" aria-label={title}>
      <h2 className="kx-section-title">
        {title}
        {count ? <span className="kx-count">{count}</span> : null}
      </h2>
      {children}
    </section>
  );
}

export function Pill({ tone = 'neutral', children }: { tone?: 'neutral' | 'accent' | 'good' | 'warn' | 'bad'; children: ReactNode }) {
  return <span className="kx-pill" data-tone={tone}>{children}</span>;
}

const HEALTH_LABEL: Record<HealthStatus, string> = { green: 'Healthy', yellow: 'Needs a look', red: 'Down', unset: 'Not set' };

export function HealthDot({ status }: { status: HealthStatus }) {
  return <span className="kx-dot" data-status={status} role="img" aria-label={HEALTH_LABEL[status]} />;
}

export function healthLabel(status: HealthStatus): string {
  return HEALTH_LABEL[status];
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="kx-empty">{children}</p>;
}

export interface ShellProps {
  perms?: Record<string, boolean> | null;
  navOrder?: string[] | null;
  platformLogo?: string | null;
}

export function ExampleNote({ children = 'Live numbers are not connected to this screen yet.' }: { children?: ReactNode }) {
  return <div className="kx-demo-note" role="note">Example data. {children}</div>;
}

export function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="kx-bar-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <div className="kx-bar-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}
