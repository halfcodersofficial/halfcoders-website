import type { Metadata } from "next";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

// No Suspense on purpose — see the sign-in page.
export default function Page() {
    return <ForgotPasswordForm />;
}
