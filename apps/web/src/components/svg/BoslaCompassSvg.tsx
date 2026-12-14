'use client';

import React from 'react';
import { formatNumber } from '@/lib/api';
import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';
import { useI18n } from '@/i18n/I18nProvider';

interface BoslaCompassSvgProps {
  /** Rotation angle prop preserved for backwards API compatibility */
  bearingDeg?: number;
  /** Optional size utility class */
  className?: string;
  /** Compact variant for auth portals or badges */
  variant?: 'hero' | 'lens' | 'seal';
  /** Active doctrinal stage index (0, 1, 2) */
  activeStage?: number;
  /** Optional interactive click handler */
  onSelectBearing?: (stageIndex: number) => void;
  /** Render the brand logo cleanly against dark backgrounds even in light theme */
  onDark?: boolean;
}

export function BoslaCompassSvg({
  bearingDeg = 28,
  className = '',
  variant = 'hero',
  activeStage = 0,
  onSelectBearing,
  onDark = true,
}: BoslaCompassSvgProps) {
  const { isEn } = useI18n();

  const stageLabel =
    activeStage === 0
      ? isEn
        ? 'Applied Foundation'
        : 'الأساس التطبيقي'
      : activeStage === 1
        ? isEn
          ? 'Field Discipline'
          : 'الانضباط الميداني'
        : isEn
          ? 'Executive Leadership'
          : 'القيادة التنفيذية';

  const containerBg = onDark
    ? 'border-[#8CA2FF]/30 bg-[#0B1440] shadow-[0_14px_34px_-12px_rgba(3,7,28,0.8)]'
    : 'border-bosla-line bg-bosla-deep shadow-sm';

  return (
    <div className={`relative select-none flex flex-col items-center justify-center ${className}`}>
      <div
        onClick={onSelectBearing ? () => onSelectBearing((activeStage + 1) % 3) : undefined}
        className={`flex h-full w-full aspect-square items-center justify-center rounded-2xl border p-4 ${containerBg} ${
          onSelectBearing ? 'cursor-pointer' : ''
        }`}
      >
        <BoslaBrandLogo
          onDark={onDark}
          alt={isEn ? 'BOSLA Academy' : 'أكاديمية بوصلة'}
          className="h-3/4 w-3/4 object-contain"
        />
      </div>

      {variant === 'lens' && (
        <div className="mt-3 flex items-center justify-center gap-2 text-xs font-medium text-[#A9B1E0]">
          <span className="inline-block h-2 w-2 rounded-full bg-[#7C95FF]" />
          <span>{isEn ? 'Current Track:' : 'المسار الحالي:'}</span>
          <span className="font-semibold text-[#EEF0FF] tabular-nums">
            {formatNumber(Math.round(((bearingDeg % 360) + 360) % 360))}° — {stageLabel}
          </span>
        </div>
      )}
    </div>
  );
}
