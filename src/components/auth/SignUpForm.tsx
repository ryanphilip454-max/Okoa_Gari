"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserAdd01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { normalizeKenyanPhone } from "@/lib/auth/phone";
import { getHomePath, getSignInPath, type UserRole } from "@/lib/auth/roles";
import { getSignUpErrorMessage } from "@/lib/auth/sign-up-errors";
import { createClient } from "@/lib/supabase/client";
import styles from "./AuthForm.module.css";

type FieldName = "fullName" | "phone" | "email" | "password" | "confirmPassword";
type FieldErrors = Partial<Record<FieldName, string>>;

const initialValues: Record<FieldName, string> = {
  fullName: "",
  phone: "",
  email: "",
  password: "",
  confirmPassword: "",
};

function validate(values: Record<FieldName, string>): FieldErrors {
  const errors: FieldErrors = {};

  if (values.fullName.trim().length < 2) {
    errors.fullName = "Enter your full name.";
  }

  if (!values.phone.trim()) {
    errors.phone = "Enter your phone number.";
  } else if (!normalizeKenyanPhone(values.phone)) {
    errors.phone =
      "Enter a valid Kenyan mobile number, e.g. 0712 345 678 or +254 712 345 678.";
  }

  const email = values.email.trim();
  if (!email) {
    errors.email = "Enter your email address.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = "Enter a valid email address.";
  }

  if (!values.password) {
    errors.password = "Enter a password.";
  } else if (values.password.length < 8) {
    errors.password = "Use at least 8 characters.";
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = "Confirm your password.";
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = "Passwords do not match.";
  }

  return errors;
}

export function SignUpForm({ role }: { role: UserRole }) {
  const router = useRouter();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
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

    const phone = normalizeKenyanPhone(values.phone);
    if (!phone) {
      setErrors((current) => ({
        ...current,
        phone:
          "Enter a valid Kenyan mobile number, e.g. 0712 345 678 or +254 712 345 678.",
      }));
      return;
    }

    const email = values.email.trim();
    setIsSubmitting(true);

    try {
      const supabase = createClient();
      const emailRedirectTo = `${window.location.origin}${getSignInPath(role)}?confirmed=1`;
      const { data, error } = await supabase.auth.signUp({
        email,
        password: values.password,
        options: {
          emailRedirectTo,
          data: {
            role,
            full_name: values.fullName.trim(),
            phone,
          },
        },
      });

      if (error) {
        setFormError(getSignUpErrorMessage(error));
        setIsSubmitting(false);
        return;
      }

      if (data.session) {
        router.replace(getHomePath(role));
        router.refresh();
        return;
      }

      setSubmittedEmail(email);
      setIsSubmitting(false);
    } catch (error) {
      setFormError(
        error instanceof Error && error.message.startsWith("Missing Supabase")
          ? error.message
          : "We could not create your account. Please try again.",
      );
      setIsSubmitting(false);
    }
  }

  if (submittedEmail) {
    const accountType = role === "customer" ? "customer" : "driver";
    return (
      <div className={styles.success} role="status">
        <h2>Check your email</h2>
        <p>
          We sent a confirmation link to <strong>{submittedEmail}</strong>.
          Confirm your email address to activate your {accountType} account,
          then sign in to continue.
        </p>
        <Link href={getSignInPath(role)}>Go to sign in</Link>
      </div>
    );
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      <div className={styles.fields}>
        <Input
          label="Full name"
          name="full_name"
          autoComplete="name"
          required
          value={values.fullName}
          onChange={handleChange("fullName")}
          error={errors.fullName}
          disabled={isSubmitting}
        />
        <Input
          label="Phone number"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0712 345 678"
          hint="Kenyan mobile number. Saved in +254 format."
          required
          value={values.phone}
          onChange={handleChange("phone")}
          error={errors.phone}
          disabled={isSubmitting}
        />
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
          autoComplete="new-password"
          hint="At least 8 characters."
          required
          value={values.password}
          onChange={handleChange("password")}
          error={errors.password}
          disabled={isSubmitting}
        />
        <Input
          label="Confirm password"
          name="confirm_password"
          type="password"
          autoComplete="new-password"
          required
          value={values.confirmPassword}
          onChange={handleChange("confirmPassword")}
          error={errors.confirmPassword}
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
        loadingText={`Creating ${role} account`}
        leadingIcon={UserAdd01Icon}
      >
        Create account
      </Button>
    </form>
  );
}
