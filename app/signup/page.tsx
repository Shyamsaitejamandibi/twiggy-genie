import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUp() {
  return <AuthForm mode="signup" />;
}
