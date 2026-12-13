import { Loader2, type LucideIcon } from 'lucide-react';

export function LoadingIcon({
  icon: Icon = Loader2,
  className = 'h-4 w-4',
}: {
  icon?: LucideIcon;
  className?: string;
}) {
  return <Icon className={`animate-spin motion-reduce:animate-none ${className}`} aria-hidden="true" />;
}
