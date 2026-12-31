"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Login01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import {
  getHomePath,
  getRoleLabel,
  type UserRole,
} from "@/lib/auth/roles";
import {
  getProfileForUser,
  type ProfileResult,
} from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/client";
import styles from "./AuthForm.module.css";

type FieldName = "email" | "password";
type FieldErrors = Partial<Record<FieldName, string>>;

const initialValues: Record<FieldName, string> = {
  email: "",
  password: "",
};

function validate(values: Record<FieldName, string>): FieldErrors {
  const errors: FieldErrors = {};
  const email = values.email.trim();

  if (!email) {
    errors.email = "Enter your email address.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (!values.password) {
    errors.password = "Enter your password.";
  }

  return errors;
}

type SignInFormProps = {
  role: UserRole;
  confirmed?: boolean;
  confirmationError?: string | null;
};

export function SignInForm({
  role,
  confirmed = false,
  confirmationError = null,
}: SignInFormProps) {
  const router = useRouter();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handleChange(field: FieldName) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      const value = event.target.value;
      setValues((current) => ({ ...current, [field]: value }));
      setErrors((current) => ({ ...current, [field]: undefined }));
      setFormError(null);
    };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    setFormError(null);
    const nextErrors = validate(values);
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: values.email.trim(),
        password: values.password,
      });

      if (error || !data.user) {
        setFormError(error?.message ?? "We could not sign you in. Please try again.");
        setIsSubmitting(false);
        return;
      }

      let profileResult: ProfileResult;
      try {
        profileResult = await getProfileForUser(supabase, data.user.id);
      } catch {
        await supabase.auth.signOut();
        setFormError("We could not load your profile. Please try again.");
        setIsSubmitting(false);
        return;
      }

      if (profileResult.status === "error") {
        await supabase.auth.signOut();
        setFormError("We could not load your profile. Please try again.");
        setIsSubmitting(false);
        return;
      }

      if (profileResult.status === "missing") {
        await supabase.auth.signOut();
        setFormError(
          "This account does not have a customer or driver profile, so it cannot access Okoa Gari.",
        );
        setIsSubmitting(false);
        return;
      }

      const signedInRole = profileResult.profile.role;

      if (signedInRole !== role) {
        await supabase.auth.signOut();
        setFormError(
          `This account is registered as a ${signedInRole}. Use the ${getRoleLabel(signedInRole).toLowerCase()} sign-in page instead.`,
        );
        setIsSubmitting(false);
        return;
      }

      router.replace(getHomePath(role));
      router.refresh();
    } catch (error) {
      setFormError(
        error instanceof Error && error.message.startsWith("Missing Supabase")
          ? error.message
          : "We could not sign you in. Check your connection and try again.",
      );
      setIsSubmitting(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      {confirmationError ? (
        <p className={styles.error} role="alert">
          {confirmationError}
        </p>
      ) : confirmed ? (
        <p className={styles.notice} role="status">
          Email confirmed. Sign in to continue.
        </p>
      ) : null}

      <div className={styles.fields}>
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={values.email}
          onChange={handleChange("email")}
          error={errors.email}
          disabled={isSubmitting}
        />
        <Input
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={values.password}
          onChange={handleChange("password")}
          error={errors.password}
          disabled={isSubmitting}
        />
      </div>

      {formError ? (
        <p className={styles.error} role="alert">
          {formError}
        </p>
      ) : null}

      <Button
        type="submit"
        fullWidth
        loading={isSubmitting}
        loadingText={`Signing in as ${role}`}
        leadingIcon={Login01Icon}
      >
        Sign in
      </Button>
    </form>
  );
}
