import { redirect } from 'next/navigation';
import { serverApiGet } from '@/lib/api';

export default async function AskBoslaRedirect() {
  const publicLayout = await serverApiGet<{ layout?: { contact?: { whatsapp?: string } } }>('/catalog/live-layout?pageKey=home');
  const number = publicLayout?.layout?.contact?.whatsapp?.replace(/[^0-9]/g, '');
  redirect(number ? 'https://wa.me/' + number : '/contact');
}
