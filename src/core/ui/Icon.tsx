import type { PluginIconName } from '@core/plugins/types';
import {
  BarChart3,
  BookOpen,
  CheckSquare,
  Flame,
  HeartHandshake,
  Sparkles,
  Target,
  Wallet,
} from 'lucide-react';

export function PluginIcon({
  name,
  className = 'h-4 w-4',
}: {
  name: PluginIconName;
  className?: string;
}) {
  switch (name) {
    case 'flame':
      return <Flame className={className} aria-hidden="true" />;
    case 'check-square':
      return <CheckSquare className={className} aria-hidden="true" />;
    case 'book-open':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'wallet':
      return <Wallet className={className} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'bar-chart-3':
      return <BarChart3 className={className} aria-hidden="true" />;
    case 'target':
      return <Target className={className} aria-hidden="true" />;
    case 'heart-handshake':
      return <HeartHandshake className={className} aria-hidden="true" />;
  }
}
