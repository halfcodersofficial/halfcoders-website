"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { saveCoupon } from "@/lib/savedCoupon";
import { formatBDT } from "@/lib/utils";
import { couponService } from "@/services";

/**
 * Checks a code a visitor was handed — by a share link, or the offer popup's
 * Claim Offer — keeps it for checkout (which applies it by itself) and says
 * what it does, or why it won't.
 */
export const takeCoupon = (code: string) =>
    couponService
        .check(code)
        .then((result) => {
            if (!result.usable) {
                toast.error(`${result.code}: ${result.reason ?? "এই কোডটি এখন ব্যবহার করা যাবে না।"}`);
                return;
            }
            saveCoupon(result.code);
            const off =
                result.kind === "PERCENT"
                    ? `${result.value}% ছাড়${result.maxDiscount ? ` (সর্বোচ্চ ${formatBDT(result.maxDiscount)})` : ""}`
                    : `${formatBDT(result.value ?? 0)} ছাড়`;
            const where = result.allCourses ? "যেকোনো কোর্সে" : result.courses?.length === 1 ? `“${result.courses[0].title}” কোর্সে` : "নির্দিষ্ট কোর্সগুলোতে";
            toast.success(`${result.code} কোড সেভ হয়েছে${result.label ? ` · ${result.label}` : ""}`, {
                description: `${where} ${off}। চেকআউটে কোডটি নিজে থেকেই যোগ হয়ে যাবে।`,
                duration: 8000,
            });
        })
        .catch(() => toast.error("কোডটি যাচাই করা গেল না। চেকআউটে নিজে লিখে দেখুন।"));

/**
 * Picks up `?coupon=CODE` from a share link on any page (`takeCoupon`), then
 * takes the code out of the address bar so a shared screenshot or a refresh
 * doesn't carry it on. Mounted once, in the root layout. It reads the address
 * once, on the page load: a link inside the site calls `takeCoupon` itself.
 */
export default function CouponCapture() {
    useEffect(() => {
        const url = new URL(window.location.href);
        const code = url.searchParams.get("coupon")?.trim();
        if (!code) return;

        url.searchParams.delete("coupon");
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);

        void takeCoupon(code);
    }, []);

    return null;
}
