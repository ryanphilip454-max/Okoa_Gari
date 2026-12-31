import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignInForm } from "@/components/auth/SignInForm";

export const metadata: Metadata = {
  title: "Customer sign in | Okoa Gari",
};

type SignInPageProps = {
  searchParams: Promise<{
    confirmed?: string | string[];
    error?: string | string[];
    error_description?: string | string[];
  }>;
};

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function CustomerSignInContent({ searchParams }: SignInPageProps) {
  const params = await searchParams;
  const confirmed = firstValue(params.confirmed) === "1";
  const error = firstValue(params.error);
  const errorDescription = firstValue(params.error_description);
  const confirmationError = error
    ? decodeURIComponent((errorDescription ?? error).replace(/\+/g, " "))
    : null;

  return (
    <AuthShell role="customer" mode="sign-in">
      <SignInForm
        role="customer"
        confirmed={confirmed}
        confirmationError={confirmationError}
      />
    </AuthShell>
  );
}

export default function CustomerSignInPage(props: SignInPageProps) {
  return (
    <Suspense
      fallback={
        <AuthShell role="customer" mode="sign-in">
          <SignInForm role="customer" />
        </AuthShell>
      }
    >
      <CustomerSignInContent {...props} />
    </Suspense>
  );
}
