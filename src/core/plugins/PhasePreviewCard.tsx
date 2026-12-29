import { PluginIcon } from '@core/ui/Icon';
import type { WidgetSize } from '@shared/schemas/base';
import { ArrowUpRight, Layers, ShieldCheck } from 'lucide-react';
import type { PluginIconName, SpaceContext } from './types';

interface PreviewProps {
  pluginId: string;
  title: string;
  description: string;
  phase: 1 | 2 | 3 | 4;
  icon: PluginIconName;
  highlights: string[];
  context: SpaceContext;
  mode: 'route' | 'widget';
  size?: WidgetSize;
}

export function PhasePreviewCard({
  title,
  description,
  phase,
  icon,
  highlights,
  context,
  mode,
}: PreviewProps) {
  if (mode === 'widget') {
    return (
      <div className="flex h-full flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)]"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <PluginIcon name={icon} className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {title}
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Scheduled for Phase {phase}
              </p>
            </div>
          </div>
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
            style={{
              backgroundColor: 'var(--bg-surface-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            Phase {phase}
          </span>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {description}
        </p>

        <div
          className="flex items-center justify-between pt-1 text-[11px]"
          style={{ color: 'var(--text-muted)' }}
        >
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            {context.spaceType === 'personal' ? 'Private scope' : 'Shared circle'}
          </span>
          <span
            className="inline-flex items-center gap-0.5 font-medium"
            style={{ color: 'var(--accent)' }}
          >
            Manifest active <ArrowUpRight className="h-3 w-3" />
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="surface-card p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)]"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <PluginIcon name={icon} className="h-6 w-6" />
            </span>
            <div>
              <p
                className="text-xs font-medium uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Plugin Skeleton · Phase {phase} Delivery
              </p>
              <h1
                className="text-2xl font-medium sm:text-3xl"
                style={{ color: 'var(--text-primary)' }}
              >
                {title}
              </h1>
            </div>
          </div>

          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Layers className="h-3.5 w-3.5" />
            Lazy-loaded chunk
          </span>
        </div>

        <p
          className="mt-4 text-sm leading-relaxed sm:text-base"
          style={{ color: 'var(--text-secondary)' }}
        >
          {description}
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {highlights.map((item) => (
            <div
              key={item}
              className="rounded-[var(--radius-md)] border p-3.5 text-sm"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {item}
            </div>
          ))}
        </div>

        <p className="mt-6 text-xs" style={{ color: 'var(--text-muted)' }}>
          Phase 1 verifies strict manifest isolation, lazy chunk loading, soft-state toggling
          (turning this module off hides all routes and widgets while preserving records), and full
          JSON backup portability before Phase {phase} domain features are built.
        </p>
      </div>
    </div>
  );
}
