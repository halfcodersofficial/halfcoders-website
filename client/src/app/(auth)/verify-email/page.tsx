import type { Metadata } from "next";
import VerifyEmailForm from "@/components/auth/VerifyEmailForm";

export const metadata: Metadata = { title: "Verify your email", robots: { index: false } };

// No Suspense on purpose — see the sign-in page.
export default function Page() {
    return <VerifyEmailForm />;
}
