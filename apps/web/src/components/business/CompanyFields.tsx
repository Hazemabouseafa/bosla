import { TextInput } from '@/components/ui/FormControls';
import { Field, inputClassName } from '@/components/ui/primitives';
import { useI18n } from '@/i18n/I18nProvider';

export type CompanyDetails = {
  companyName: string;
  email: string;
  teamSize: string;
  notes: string;
};

export function readCompanyDetails(form: HTMLFormElement): CompanyDetails {
  const data = new FormData(form);
  const read = (name: keyof CompanyDetails) => String(data.get(name) ?? '').trim();
  return {
    companyName: read('companyName'),
    email: read('email'),
    teamSize: read('teamSize'),
    notes: read('notes'),
  };
}

export function CompanyFields({ initial, team = true }: {
  initial?: Partial<CompanyDetails>;
  team?: boolean;
}) {
  const { isEn } = useI18n();
  return (
    <>
      <Field id="company" label={isEn ? 'Company name' : 'اسم الشركة'} required>
        <TextInput id="company" name="companyName" autoComplete="organization"
          defaultValue={initial?.companyName} minLength={2} maxLength={150}
          pattern={/.*\S.*\S.*/.source} required />
      </Field>
      <Field id="company-email" label={isEn ? 'Work email' : 'بريد العمل'} required>
        <TextInput id="company-email" name="email" type="email" autoComplete="email"
          defaultValue={initial?.email} dir="ltr" maxLength={150} pattern={/.+@.+\..+/.source} required />
      </Field>
      {team && (
        <Field id="company-team-size" label={isEn ? 'Team size' : 'عدد أفراد الفريق'} required>
          <TextInput id="company-team-size" name="teamSize" type="number" inputMode="numeric"
            defaultValue={initial?.teamSize} min={1} max={100000} step={1} required />
        </Field>
      )}
      <div className="sm:col-span-2">
        <Field id="company-needs" label={team
          ? (isEn ? 'Training needs' : 'احتياجات الفريق التدريبية')
          : (isEn ? 'What do you need?' : 'إيه احتياج شركتك؟')} required>
          <textarea id="company-needs" name="notes" maxLength={1000} rows={3}
            defaultValue={initial?.notes} className={inputClassName} required
            onChange={event => event.currentTarget.setCustomValidity(
              event.currentTarget.value.trim() ? '' : (isEn ? 'Enter your requirements.' : 'اكتب تفاصيل الطلب.'),
            )} />
        </Field>
      </div>
    </>
  );
}
