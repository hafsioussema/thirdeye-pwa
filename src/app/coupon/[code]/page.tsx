import { Suspense } from "react";
import { CouponView } from "@/components/engagement/coupon-view";

export const metadata = { title: "Votre coupon", robots: { index: false, follow: false } };

/** Public coupon page: the code is the capability, the page only reads (it never uses the coupon). */
export default function Page() {
  return <Suspense><CouponView /></Suspense>;
}
