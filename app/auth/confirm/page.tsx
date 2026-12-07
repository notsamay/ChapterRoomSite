import type { Metadata } from "next";
import AuthConfirm from "@/components/auth/AuthConfirm";
import "../../pay/pay.css";
import "../auth.css";

// Where the account emails land: confirm a new account, set a new password, confirm a new address.
// The links carry a one-time token, so the page is never indexed and never tells another site its
// address.
export const metadata: Metadata = {
  title: "Your account",
  description: "Confirm your email or set a new password for Chapter Room.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function AuthConfirmPage() {
  return <AuthConfirm />;
}
