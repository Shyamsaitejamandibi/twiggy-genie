import type { UIMessage } from "ai";
import { fetchQuery } from "convex/nextjs";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Chat } from "@/components/Chat";
import { Header } from "@/components/Header";
import { api } from "@/convex/_generated/api";
import { convexAuthNextjsAccessToken } from "@/lib/convexAuth";
import { suggestionsFor } from "@/lib/suggestions";

export default function Home() {
  return (
    <div className="flex h-dvh flex-col">
      <Header />
      <Suspense>
        <Conversation />
      </Suspense>
    </div>
  );
}

async function Conversation() {
  const token = await convexAuthNextjsAccessToken();
  if (!token) redirect("/signin");
  const [me, chat] = await Promise.all([
    fetchQuery(api.users.me, {}, { token }),
    fetchQuery(api.chats.load, {}, { token }),
  ]);
  if (!me?.onboarded) redirect("/profile");
  return <Chat initialMessages={JSON.parse(chat) as UIMessage[]} suggestions={suggestionsFor(me, new Date())} />;
}
