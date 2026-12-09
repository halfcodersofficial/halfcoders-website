import type { Metadata } from "next";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

// No Suspense on purpose — see the sign-in page.
export default function Page() {
    return <ResetPasswordForm />;
}
