// What a person reads when Supabase Auth says no, on the portal's sign-in and on the email-link
// page (/auth/confirm). Supabase's own wording ("Invalid login credentials", "Email not confirmed",
// "email rate limit exceeded") is written for developers; these are the same answers, for people.

type AuthErrorLike = { message?: string; code?: string; status?: number; name?: string } | null | undefined;

/** The seconds Supabase says to wait ("…you can only request this after 27 seconds."), if it said. */
export function retryAfterSeconds(error: AuthErrorLike): number | null {
  const m = /after (\d+) seconds?/.exec(error?.message ?? "");
  return m ? Number(m[1]) : null;
}

export const isEmailNotConfirmed = (e: AuthErrorLike) => e?.code === "email_not_confirmed" || e?.message === "Email not confirmed";
export const isExpiredLink = (e: AuthErrorLike) =>
  e?.code === "otp_expired" || e?.code === "flow_state_not_found" || /invalid or has expired/i.test(e?.message ?? "");

export function authMessage(error: AuthErrorLike, fallback = "Something went wrong. Try again."): string {
  if (!error) return fallback;
  const code = error.code ?? "";
  const msg = error.message ?? "";
  if (code === "invalid_credentials" || msg === "Invalid login credentials") return "That email and password don’t match an account.";
  if (isEmailNotConfirmed(error)) return "Confirm your email first: open the link we sent you, or send a new one.";
  // Matched on the words as well as the code: the code is only readable when the response's API
  // version header is, and Supabase's wording has been stable for longer than its codes.
  const wait = retryAfterSeconds(error);
  if (wait) return `Wait ${wait} seconds, then try again.`;
  if (code === "over_email_send_rate_limit" || /email rate limit exceeded/i.test(msg)) {
    return "Too many emails have been sent just now. Wait a few minutes, then try again.";
  }
  if (code === "over_request_rate_limit" || /request rate limit/i.test(msg)) return "Too many tries in a row. Wait a minute, then try again.";
  if (code === "same_password" || /different from the old password/i.test(msg)) return "That’s your current password. Choose a new one.";
  if (code === "weak_password") return msg || "Choose a stronger password.";
  if (isExpiredLink(error)) return "This link has expired or was already used.";
  if (/error sending/i.test(msg)) return "We couldn’t send the email just now. Try again in a few minutes.";
  if (error.name === "AuthRetryableFetchError" || /fetch|network/i.test(msg)) return "Couldn’t reach Chapter Room. Check your connection and try again.";
  return msg || fallback;
}
