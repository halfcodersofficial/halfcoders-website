import type { Metadata } from "next";
import LoginForm from "@/components/auth/LoginForm";
import GuestOnly from "@/components/shared/GuestOnly";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

// No Suspense on purpose: nothing here may suspend, so the form is in the
// prebuilt HTML. A `useSearchParams` slipped in below now fails the build
// instead of quietly turning the form back into a grey block.
export default function Page() {
    return (
        <GuestOnly>
            <LoginForm />
        </GuestOnly>
    );
}
