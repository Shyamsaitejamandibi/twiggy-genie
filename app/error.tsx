"use client";

import { useEffect } from "react";

export default function ErrorPage({ error }: { error: unknown }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto max-w-xl px-5 py-16">
      <h1 className="text-4xl">Something went wrong</h1>
      <p className="mt-3">Your cart, chats and orders are saved. If your session has ended, you&apos;ll be asked to sign in again.</p>
      <button type="button" className="button mt-6" onClick={() => window.location.reload()}>Reload the page</button>
    </main>
  );
}
