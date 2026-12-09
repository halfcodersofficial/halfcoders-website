import type { Metadata } from "next";
import RegisterForm from "@/components/auth/RegisterForm";
import GuestOnly from "@/components/shared/GuestOnly";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };

// No Suspense on purpose — see the sign-in page.
export default function Page() {
    return (
        <GuestOnly>
            <RegisterForm />
        </GuestOnly>
    );
}
