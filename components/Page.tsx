import type { ReactNode } from "react";
import { Header } from "./Header";

export function Page({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-2xl px-4 pt-6 pb-16 sm:px-6">
        <h1 className="text-4xl">{title}</h1>
        {intro && <p className="mt-3">{intro}</p>}
        <div className="mt-8">{children}</div>
      </main>
    </>
  );
}
