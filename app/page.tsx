import type { UIMessage } from "ai";
import { fetchQuery } from "convex/nextjs";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Chat } from "@/components/Chat";
import { Header } from "@/components/Header";
import { api } from "@/convex/_generated/api";
import { CHAT_KEY } from "@/lib/chatKey";
import { convexAuthNextjsAccessToken } from "@/lib/convexAuth";
import { suggestionsFor } from "@/lib/suggestions";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex h-dvh flex-col">
      <Header />
      <Suspense>
        <Conversation searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/**
 * `/` opens the latest chat and `/?chat=<key>` a particular one. A key with nothing saved under
 * it is a blank chat, which is how "New chat" works.
 */
async function Conversation({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { chat } = await searchParams;
  const wanted = typeof chat === "string" && CHAT_KEY.test(chat) ? chat : undefined;
  const token = await convexAuthNextjsAccessToken();
  if (!token) redirect("/signin");
  const [me, saved] = await Promise.all([
    fetchQuery(api.users.me, {}, { token }),
    chat && !wanted ? null : fetchQuery(api.chats.load, { chat: wanted }, { token }),
  ]);
  if (!me?.onboarded) redirect("/profile");
  const key = saved?.key ?? wanted ?? crypto.randomUUID();
  const messages = JSON.parse(saved?.messages ?? "[]") as UIMessage[];
  // A different key is a different Chat, so nothing half-done in one can reach another.
  return <Chat key={key} chatKey={key} initialMessages={messages} suggestions={suggestionsFor(me, new Date())} />;
}
