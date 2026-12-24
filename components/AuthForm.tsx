"use client";

import { useSignInWithUsernamePassword, useSignUpWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";

const ERRORS: Record<string, string> = {
  USERNAME_TAKEN: "That username is taken. Try another.",
  USERNAME_TOO_SHORT: "Enter a username.",
  USERNAME_TOO_LONG: "Use a username of up to 100 characters.",
  USERNAME_HAS_SURROUNDING_WHITESPACE: "Remove the space before or after your username.",
  USERNAME_HAS_INVALID_CHARACTERS: "Use only ordinary letters, numbers and symbols in your username.",
  PASSWORD_TOO_SHORT: "Use a longer password: at least 8 characters.",
  PASSWORD_TOO_LONG: "Use a shorter password.",
  PASSWORD_HAS_SURROUNDING_WHITESPACE: "Remove the space before or after your password.",
  PASSWORD_TOO_COMMON: "That password is easy to guess. Choose a different one.",
  RATE_LIMITED: "Too many tries. Wait a minute, then try again.",
  // One message for both, so the form doesn't reveal which usernames exist.
  USER_NOT_FOUND: "That username and password don't match.",
  INVALID_CREDENTIALS: "That username and password don't match.",
};

export function AuthForm({ mode }: { mode: "signin" | "signup" }) {
  const { signIn, pending: signingIn } = useSignInWithUsernamePassword(api.auth);
  const { signUp, pending: signingUp } = useSignUpWithUsernamePassword(api.auth);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const isNew = mode === "signup";
  const busy = signingIn || signingUp || done;

  async function submit(form: FormData) {
    setError(null);
    const credentials = { username: String(form.get("username")).trim().toLowerCase(), password: String(form.get("password")) };
    const result = await (isNew ? signUp : signIn)(credentials);
    if (result.status === "complete") {
      setDone(true);
      window.location.assign(isNew ? "/profile" : "/");
    } else {
      setError(ERRORS[result.userError.error] ?? "That didn't work. Check your connection and try again.");
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl content-center gap-10 px-5 py-10 md:grid-cols-[1.2fr_1fr] md:items-center md:gap-16">
      <div>
        <p className="text-2xl font-extrabold tracking-tight [font-stretch:125%]">Twiggy Genie</p>
        <h1 className="mt-6 text-5xl sm:text-6xl">Say what you want. Eat it soon.</h1>
        <p className="mt-4 max-w-md">Tell Genie “something spicy under ₹300, no peanuts” and it finds the dish, checks it&apos;s safe for you, and orders when you say yes. Works from Claude and other assistants too.</p>
      </div>
      {/* onSubmit rather than action, because React resets uncontrolled fields after an action. */}
      <form
        className="bill px-6 pt-8 pb-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget));
        }}
      >
        <h2 className="text-2xl">{isNew ? "Create your account" : "Sign in"}</h2>
        <label className="mt-5 block">
          Username
          <input name="username" autoComplete="username" autoCapitalize="none" required maxLength={100} className="field mt-1" />
        </label>
        <label className="mt-4 block">
          Password
          <input name="password" type="password" autoComplete={isNew ? "new-password" : "current-password"} required className="field mt-1" />
        </label>
        {error && <p role="alert" className="mt-3 text-beet">{error}</p>}
        <button className="button mt-5 w-full" disabled={busy}>{isNew ? "Create account" : "Sign in"}</button>
        <p className="mt-4">
          {isNew ? "Have an account? " : "New here? "}
          <Link className="link" href={isNew ? "/signin" : "/signup"}>{isNew ? "Sign in" : "Create an account"}</Link>
        </p>
      </form>
    </main>
  );
}
