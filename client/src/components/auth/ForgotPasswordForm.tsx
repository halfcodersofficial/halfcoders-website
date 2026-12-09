"use client";

import { useMutation } from "@tanstack/react-query";
import { KeyRound, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AuthSubmitButton } from "@/components/auth/AuthSubmitButton";
import { GoogleLogo } from "@/components/auth/ContinueWithGoogle";
import { AuthField } from "@/components/shared/AuthField";
import { useSearchParam } from "@/hooks/useSearchParam";
import { useZodForm } from "@/hooks/useZodForm";
import envConfig from "@/lib/envConfig";
import { getApiErrorMessage } from "@/lib/httpClient";
import { emailField } from "@/lib/validation";
import { authService } from "@/services";

const schema = z.object({ email: emailField });

/**
 * Asks for a reset code by email, then moves on to entering it. An account
 * made with Google gets no code — it has no password — so the screen says so
 * up front, the same for everyone.
 */
export default function ForgotPasswordForm() {
    const router = useRouter();
    // The address typed on the sign-in screen, carried across.
    const typedEmail = useSearchParam("email");

    const request = useMutation({
        mutationFn: (values: z.output<typeof schema>) => authService.forgotPassword(values.email),
        onSuccess: (_result, values) => {
            // The API answers the same way whether or not the email is on
            // file, so this screen does too.
            toast.success("If an account uses that email, a reset code is on its way.");
            router.push(`/reset-password?email=${encodeURIComponent(values.email.trim().toLowerCase())}`);
        },
        onError: (error) => toast.error(getApiErrorMessage(error, "Couldn't send a reset code.")),
    });

    const form = useZodForm({
        schema,
        initialValues: { email: typedEmail ?? "" },
        onSubmit: (values) => request.mutate(values),
    });

    // Opened as a fresh page, the prebuilt form starts empty: fill the address
    // in once the page is live and can read it.
    const { reset } = form;
    useEffect(() => {
        if (typedEmail) reset({ email: typedEmail });
    }, [typedEmail, reset]);

    return (
        <div className="space-y-6">
            <header className="text-center">
                <span className="mx-auto mb-4 grid size-12 place-items-center rounded-md border border-primary/30 bg-primary/5 text-primary">
                    <KeyRound className="size-6" />
                </span>
                <h1 className="text-2xl font-bold">Forgot your password?</h1>
                <p className="mt-1 text-sm text-muted-foreground">Enter your email and we&apos;ll send you a code to choose a new one.</p>
            </header>

            <form className="space-y-4" noValidate onSubmit={form.handleSubmit}>
                <AuthField
                    form={form}
                    name="email"
                    label="Email address"
                    icon={Mail}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    autoFocus
                />
                <AuthSubmitButton size="lg" variant="brand" className="h-13 w-full text-base" isLoading={request.isPending}>
                    Send reset code
                </AuthSubmitButton>
            </form>

            {envConfig.googleClientId && (
                <div className="flex items-start gap-3 rounded-md border border-border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground">
                    <span className="mt-0.5">
                        <GoogleLogo />
                    </span>
                    <p>
                        Made your account with Google? It doesn&apos;t use a password, so no code will come.{" "}
                        <Link href="/login" className="font-semibold text-primary hover:underline">
                            Sign in with Google
                        </Link>{" "}
                        instead.
                    </p>
                </div>
            )}

            <p className="text-center text-sm text-muted-foreground">
                Remembered it?{" "}
                <Link href="/login" className="font-semibold text-primary hover:underline">
                    Sign in
                </Link>
            </p>
        </div>
    );
}
