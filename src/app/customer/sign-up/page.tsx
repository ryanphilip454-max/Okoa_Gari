import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignUpForm } from "@/components/auth/SignUpForm";

export const metadata: Metadata = {
  title: "Create a customer account | Okoa Gari",
};

export default function CustomerSignUpPage() {
  return (
    <AuthShell role="customer" mode="sign-up">
      <SignUpForm role="customer" />
    </AuthShell>
  );
}
