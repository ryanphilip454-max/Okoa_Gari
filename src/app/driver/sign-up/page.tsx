import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignUpForm } from "@/components/auth/SignUpForm";

export const metadata: Metadata = {
  title: "Create a driver account | Okoa Gari",
};

export default function DriverSignUpPage() {
  return (
    <AuthShell role="driver" mode="sign-up">
      <SignUpForm role="driver" />
    </AuthShell>
  );
}
