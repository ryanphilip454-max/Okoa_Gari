import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignInForm } from "@/components/auth/SignInForm";

export const metadata: Metadata = {
  title: "Driver sign in | Okoa Gari",
};

export default function DriverSignInPage() {
  return (
    <AuthShell role="driver" mode="sign-in">
      <SignInForm role="driver" />
    </AuthShell>
  );
}
