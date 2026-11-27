import React from 'react';
import { ALL_BOSLA_FONT_VAR_CLASSES } from '@/lib/bosla-fonts';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className={ALL_BOSLA_FONT_VAR_CLASSES}>{children}</div>;
}
