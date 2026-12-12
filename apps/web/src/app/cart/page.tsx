import { getCourseMarket } from '@/lib/course-market';
import { CartAndCheckoutPage } from './CartAndCheckoutPage';

export default async function CartPage({ searchParams }: { searchParams: Promise<{ market?: string }> }) {
  return <CartAndCheckoutPage market={await getCourseMarket((await searchParams).market)} />;
}
