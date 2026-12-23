export type SignUpErrorLike = {
  message: string;
  code?: string;
  status?: number;
};

export function getSignUpErrorMessage(error: SignUpErrorLike): string {
  const detail = error.message.toLowerCase();

  if (
    error.code === "user_already_exists" ||
    detail.includes("already registered") ||
    detail.includes("already exists")
  ) {
    return "An account with this email already exists. Sign in instead, or use a different email address.";
  }

  if (
    error.code === "23505" ||
    error.code === "unexpected_failure" ||
    error.status === 500 ||
    detail.includes("database error saving new user") ||
    detail.includes("profiles_phone_key") ||
    detail.includes("duplicate key") ||
    detail.includes("phone")
  ) {
    return "We could not create your account. This phone number may already be in use. If you already have an account, sign in instead, or try a different phone number.";
  }

  return error.message
    ? `We could not create your account: ${error.message}`
    : "We could not create your account. Please try again.";
}
