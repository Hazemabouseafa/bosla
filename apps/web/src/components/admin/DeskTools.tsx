'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { GripVertical, Settings2, X } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import type { DashboardNavItem } from '@/components/layout/DashboardShell';
import { useModalDialog } from '@/components/ui/useModalDialog';
import { Button } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { toast } from 'sonner';

function usePreference<T>(key: string, initial: T) {
  const [value, set] = useState(initial);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) set(JSON.parse(saved));
    } catch {
      /* session only */
    }
  }, [key]);
  return [
    value,
    (next: T) => {
      set(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* session only */
      }
    },
  ] as const;
}
const action =
  'min-h-10 px-3 rounded-lg text-sm font-semibold text-bosla-tealText hover:bg-bosla-deep disabled:opacity-40';
export function OverviewOrder({ owner, children }: { owner: string; children: React.ReactNode }) {
  const { isEn } = useI18n();
  const panels = React.Children.toArray(children);
  const defaults = panels.map((_, i) => i);
  const [order, persist] = usePreference<number[]>('bosla.layout.' + owner, defaults);
  const ids =
    Array.isArray(order) && order.length === defaults.length && defaults.every((n) => order.includes(n))
      ? order
      : defaults;
  const titles = isEn
    ? ['Daily actions', 'Key numbers', 'Courses', 'Events and enrollment']
    : ['الإجراءات اليومية', 'الأرقام الرئيسية', 'سجل الكورسات', 'الفعاليات والتسجيلات'];
  const [editing, setEditing] = useState(false);
  const move = (from: number, to: number) => {
    if (from < 0 || from >= ids.length || to < 0 || to >= ids.length) return;
    const next = [...ids];
    next.splice(to, 0, ...next.splice(from, 1));
    persist(next);
  };
  return (
    <div className="space-y-5">
      {ids.map((id) => (
        <React.Fragment key={id}>{panels[id]}</React.Fragment>
      ))}
      <button className={action} aria-expanded={editing} onClick={() => setEditing(!editing)}>
        {editing ? (isEn ? 'Done' : 'تم الترتيب') : isEn ? 'Arrange dashboard' : 'ترتيب أقسام لوحة التحكم'}
      </button>
      {editing && (
        <div className="divide-y divide-bosla-line">
          {ids.map((id, i) => (
            <div
              key={id}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', String(id))}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                move(ids.indexOf(Number(e.dataTransfer.getData('text/plain'))), i);
              }}
              className="flex items-center gap-2 text-sm"
            >
              <GripVertical size={16} />
              <span className="flex-1">{titles[id]}</span>
              <button className={action} disabled={!i} onClick={() => move(i, i - 1)}>
                {isEn ? 'Up' : 'لأعلى'}
              </button>
              <button className={action} disabled={i === ids.length - 1} onClick={() => move(i, i + 1)}>
                {isEn ? 'Down' : 'لأسفل'}
              </button>
            </div>
          ))}
          <button className={action} onClick={() => persist(defaults)}>
            {isEn ? 'Restore default order' : 'الترتيب الأصلي'}
          </button>
        </div>
      )}
    </div>
  );
}
export function DeskLinks({ owner, items }: { owner: string; items: DashboardNavItem[] }) {
  const { isEn } = useI18n();
  const [ids, save] = usePreference<string[]>('bosla.desk.' + owner, []);
  const [open, setOpen] = useState(false);
  const choices = items.filter((i) => i.id !== 'overview' && i.href);
  const pins = ids.flatMap((id) => choices.filter((i) => i.id === id));
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || from >= pins.length || to >= pins.length) return;
    const next = pins.map((i) => i.id);
    next.splice(to, 0, ...next.splice(from, 1));
    save(next);
  }
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-bosla-ink">{isEn ? 'Shortcuts' : 'اختصاراتي'}</h2>
        <button
          className={action + ' inline-flex items-center gap-2'}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Settings2 size={17} />
          {open ? (isEn ? 'Done' : 'تم') : isEn ? 'Customize shortcuts' : 'تخصيص الاختصارات'}
        </button>
      </div>
      {open && (
        <fieldset className="my-3 grid w-full gap-1 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="pb-2 text-sm text-bosla-muted">
            {isEn
              ? 'Select favorites, then drag or use the arrows to order them.'
              : 'اختار الأقسام المفضلة ورتبها بالسحب أو بالأسهم.'}
          </legend>
          {choices.map((i) => (
            <label key={i.id} className="flex items-center gap-2 py-2 text-sm">
              <input
                type="checkbox"
                checked={ids.includes(i.id)}
                onChange={(e) => save(e.target.checked ? [...ids, i.id] : ids.filter((id) => id !== i.id))}
              />
              {i.label}
            </label>
          ))}
        </fieldset>
      )}
      {pins.length > 0 && (
        <nav aria-label={isEn ? 'Favorites' : 'الأقسام المفضلة'} className="flex flex-wrap gap-2">
          {pins.map((p, index) => (
            <div
              key={p.id}
              draggable={open}
              onDragStart={(e) => e.dataTransfer.setData('text/plain', p.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                move(
                  pins.findIndex((i) => i.id === e.dataTransfer.getData('text/plain')),
                  index,
                );
              }}
              className="flex items-center rounded-lg border border-bosla-line bg-bosla-surface px-2 text-sm"
            >
              {open && <GripVertical size={16} />}
              <Link className="p-2 font-semibold hover:underline" href={p.href!}>
                {p.label}
              </Link>
              {open &&
                [-1, 1].map((step) => (
                  <button
                    className={action}
                    key={step}
                    aria-label={
                      (step < 0 ? (isEn ? 'Earlier' : 'تقديم') : isEn ? 'Later' : 'تأخير') + ' ' + p.label
                    }
                    disabled={!pins[index + step]}
                    onClick={() => move(index, index + step)}
                  >
                    {step < 0 ? '↑' : '↓'}
                  </button>
                ))}
            </div>
          ))}
        </nav>
      )}
    </div>
  );
}

type View = { name: string; role: string; hidden: number[] };
export function ViewOptions({
  owner,
  role,
  hidden,
  apply,
}: {
  owner: string;
  role: string;
  hidden: number[];
  apply: (r: string, h: number[]) => void;
}) {
  const { isEn } = useI18n();
  const [views, save] = usePreference<View[]>('bosla.user.views.' + owner, []);
  const [name, setName] = useState('');
  const columns = isEn ? ['Contact', 'Role', 'Status'] : ['بيانات التواصل', 'الدور', 'الحالة'];
  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-2 font-semibold">
        {isEn ? 'Columns and saved views' : 'الأعمدة وطرق العرض المحفوظة'}
      </summary>
      <div className="flex flex-wrap items-center gap-4 py-2">
        {columns.map((title, i) => (
          <label key={i} className="flex gap-2">
            <input
              type="checkbox"
              checked={!hidden.includes(i)}
              onChange={(e) => apply(role, e.target.checked ? hidden.filter((n) => n !== i) : [...hidden, i])}
            />
            {title}
          </label>
        ))}
        <form
          className="flex flex-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            save([...views.filter((v) => v.name !== name.trim()), { name: name.trim(), role, hidden }]);
            setName('');
          }}
        >
          <input
            required
            maxLength={40}
            className="min-w-0 rounded-lg border border-bosla-line bg-bosla-surface px-3"
            value={name}
            placeholder={isEn ? 'View name' : 'اسم طريقة العرض'}
            onChange={(e) => setName(e.target.value)}
          />
          <button className={action}>{isEn ? 'Save columns and role' : 'حفظ الأعمدة والدور'}</button>
        </form>
        <button className={action} onClick={() => apply('ALL', [])}>
          {isEn ? 'Reset' : 'إعادة ضبط'}
        </button>
      </div>
      {views.map((v) => (
        <span className="inline-flex items-center gap-1" key={v.name}>
          <button className={action} onClick={() => apply(v.role, v.hidden)}>
            {v.name}
          </button>
          <button
            className={action}
            aria-label={(isEn ? 'Remove view ' : 'حذف العرض ') + v.name}
            onClick={() => {
              const next = views.filter((x) => x.name !== v.name);
              save(next);
              toast(isEn ? 'View removed' : 'اتحذفت طريقة العرض', {
                action: {
                  label: isEn ? 'Undo' : 'تراجع',
                  onClick: () => {
                    try {
                      const current: View[] = JSON.parse(
                        localStorage.getItem('bosla.user.views.' + owner) || '[]',
                      );
                      if (!current.some((item) => item.name === v.name)) save([...current, v]);
                    } catch {
                      save(views);
                    }
                  },
                },
              });
            }}
          >
            <X size={15} />
          </button>
        </span>
      ))}
    </details>
  );
}
export type Preview = { id: string; title: string; fields: string[]; type: 'User' | 'Course' };
type Log = {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  createdAt: string;
  actor?: { fullName: string };
};
export function QuickPanel({
  item,
  logs,
  close,
  more,
}: {
  item: Preview;
  logs: Log[];
  close: () => void;
  more: () => void;
}) {
  const ref = useModalDialog(true);
  const { isEn } = useI18n();
  const events = logs.filter((l) => l.entityId === item.id && l.entityType === item.type);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-labelledby="record-name"
      className="bosla-dash-dialog bosla-admin-scope fixed m-0 ms-auto h-dvh max-h-dvh w-[min(100%,28rem)] max-w-full overflow-auto bg-bosla-surface p-6 text-bosla-ink backdrop:bg-black/50"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="record-name" className="text-xl font-bold">
          {item.title}
        </h2>
        <button className={action} aria-label={isEn ? 'Close' : 'إغلاق'} onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="my-5 space-y-2 text-sm">
        {item.fields.filter(Boolean).map((field, i) => (
          <p key={i}>
            <bdi>{field}</bdi>
          </p>
        ))}
      </div>
      <Button onClick={more}>{isEn ? 'Open details' : 'فتح التفاصيل'}</Button>
      <h3 className="mb-4 mt-8 font-bold">{isEn ? 'Recent activity' : 'أحدث العمليات'}</h3>
      {events.length === 0 && (
        <p className="text-sm text-bosla-muted">
          {isEn ? 'No matches in recent activity.' : 'مفيش عمليات مطابقة في السجل الأخير.'}
        </p>
      )}
      {events.map((event) => (
        <div key={event.id} className="border-s-2 border-bosla-line ps-4 pb-5 text-sm">
          <bdi>{event.action}</bdi>
          <p className="text-bosla-muted">
            {event.actor?.fullName} · {new Date(event.createdAt).toLocaleString(isEn ? 'en' : 'ar-EG')}
          </p>
        </div>
      ))}
    </dialog>
  );
}

type Removed = { id: string; slug: string; versions: { titleAr: string }[] };
export function RemovedCourses({ reload }: { reload: () => Promise<void> }) {
  const { isEn } = useI18n();
  const [rows, setRows] = useState<Removed[]>();
  const [busy, setBusy] = useState(false);
  async function refresh(id?: string) {
    if (busy) return;
    setBusy(true);
    try {
      if (id) {
        await apiFetch('/admin/removed-courses/' + id + '/restore', { method: 'POST' });
        setRows((old) => old?.filter((c) => c.id !== id));
        toast.success(isEn ? 'Restored as a draft' : 'تمت الاستعادة كمسودة');
        await reload();
      } else setRows(await apiFetch<Removed[]>('/admin/removed-courses'));
    } catch {
      toast.error(isEn ? 'Could not complete request' : 'تعذر إتمام الطلب، حاول مرة تانية');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="text-sm"
      onToggle={(e) => {
        if (e.currentTarget.open) void refresh();
      }}
    >
      <summary className="cursor-pointer py-3 font-semibold">
        {isEn ? 'Recoverable courses' : 'سلة المحذوفات'}
      </summary>
      <p className="text-bosla-muted">
        {isEn
          ? 'Only retained records are recoverable. Restoring does not publish.'
          : 'تظهر هنا الكورسات المحذوفة اللي ليها سجلات محفوظة فقط. الاستعادة كمسودة من غير نشر.'}
      </p>
      {busy && <p role="status">…</p>}
      {!busy && rows?.length === 0 && (
        <p className="py-3">{isEn ? 'No recoverable courses' : 'لا توجد كورسات قابلة للاستعادة'}</p>
      )}
      {rows?.map((row) => (
        <div key={row.id} className="flex flex-wrap justify-between gap-3 border-b border-bosla-line py-3">
          <strong>{row.versions[0]?.titleAr || row.slug}</strong>
          <button
            disabled={busy}
            className={action}
            onClick={() => {
              if (confirm(isEn ? 'Restore as a draft?' : 'استعادة الكورس كمسودة؟')) void refresh(row.id);
            }}
          >
            {isEn ? 'Restore draft' : 'استعادة كمسودة'}
          </button>
        </div>
      ))}
    </details>
  );
}
