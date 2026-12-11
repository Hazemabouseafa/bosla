import { headers } from 'next/headers';

export async function getCourseMarket(selection?: string): Promise<'eg' | 'international'> {
  if (selection === 'eg' || selection === 'international') return selection;
  // Region is a display hint only. Checkout amounts are determined by the API.
  const country = (await headers()).get('cf-ipcountry')?.toUpperCase();
  return country && /^[A-Z]{2}$/.test(country) && !['EG', 'XX', 'ZZ'].includes(country)
    ? 'international'
    : 'eg';
}
