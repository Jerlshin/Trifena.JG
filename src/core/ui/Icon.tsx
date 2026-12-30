import type { PluginIconName } from '@core/plugins/types';
import {
  Activity,
  BarChart3,
  BookMarked,
  BookOpen,
  Calendar,
  CheckSquare,
  Flame,
  HeartHandshake,
  Home,
  Layers,
  Plane,
  Scale,
  Sparkles,
  Target,
  Users,
  Utensils,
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
    case 'calendar':
      return <Calendar className={className} aria-hidden="true" />;
    case 'activity':
      return <Activity className={className} aria-hidden="true" />;
    case 'users':
      return <Users className={className} aria-hidden="true" />;
    case 'plane':
      return <Plane className={className} aria-hidden="true" />;
    case 'home':
      return <Home className={className} aria-hidden="true" />;
    case 'library':
      return <BookMarked className={className} aria-hidden="true" />;
    case 'scale':
      return <Scale className={className} aria-hidden="true" />;
    case 'utensils':
      return <Utensils className={className} aria-hidden="true" />;
    case 'layers':
      return <Layers className={className} aria-hidden="true" />;
  }
}
