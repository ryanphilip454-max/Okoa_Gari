import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignInForm } from "@/components/auth/SignInForm";

export const metadata: Metadata = {
  title: "Customer sign in | Okoa Gari",
};

export default function CustomerSignInPage() {
  return (
    <AuthShell role="customer" mode="sign-in">
      <SignInForm role="customer" />
    </AuthShell>
  );
}
