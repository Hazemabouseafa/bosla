import { getCourseMarket } from '@/lib/course-market';
import { CartAndCheckoutPage } from './CartAndCheckoutPage';

export const dynamic = 'force-dynamic';

export default async function CartPage() {
  return <CartAndCheckoutPage market={await getCourseMarket()} />;
}
