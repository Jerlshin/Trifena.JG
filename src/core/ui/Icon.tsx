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
  type LucideIcon,
  Plane,
  Scale,
  Sparkles,
  Target,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';

const icons: Record<PluginIconName, LucideIcon> = {
  flame: Flame,
  'check-square': CheckSquare,
  'book-open': BookOpen,
  wallet: Wallet,
  sparkles: Sparkles,
  'bar-chart-3': BarChart3,
  target: Target,
  'heart-handshake': HeartHandshake,
  calendar: Calendar,
  activity: Activity,
  users: Users,
  plane: Plane,
  home: Home,
  library: BookMarked,
  scale: Scale,
  utensils: Utensils,
  layers: Layers,
};
/** Sized by its surroundings through the `module-icon` rule. An unknown saved icon falls back safely. */
export function PluginIcon({
  name,
  className = 'module-icon',
}: {
  name: PluginIconName;
  className?: string;
}) {
  const Icon = icons[name] ?? Layers;
  return <Icon className={className} aria-hidden="true" />;
}
