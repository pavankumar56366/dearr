"use client";

import React from "react";
import { AuthShell } from "./AuthShell";
import { ForgotPasswordForm } from "./ForgotPasswordForm";

export function ForgotPasswordView() {
  return (
    <AuthShell
      title="Forgot Password"
      subtitle="Enter your registered email address to receive password recovery instructions"
      backHref="/login?mode=password"
      backLabel="Back to login"
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
