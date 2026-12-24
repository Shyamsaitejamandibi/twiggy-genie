"use client";

import { ConvexError } from "convex/values";
import { useEffect } from "react";

const signedOut = (error: unknown) =>
  error instanceof ConvexError && (error.data as { code?: unknown })?.code === "UNAUTHENTICATED";

export default function ErrorPage({ error }: { error: unknown }) {
  const ended = signedOut(error);
  useEffect(() => {
    // A full load, to drop everything the old session had on screen.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (ended) window.location.assign("/signin");
    else console.error(error);
  }, [ended, error]);

  // Live queries fail the moment someone signs out, here or in another tab. That isn't a fault.
  if (ended) return null;
  return (
    <main className="mx-auto max-w-xl px-5 py-16">
      <h1 className="text-4xl">Something went wrong</h1>
      <p className="mt-3">Your cart, chats and orders are saved. Reload the page to carry on.</p>
      <button type="button" className="button mt-6" onClick={() => window.location.reload()}>Reload the page</button>
    </main>
  );
}
