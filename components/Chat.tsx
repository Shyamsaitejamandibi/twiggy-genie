"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type DynamicToolUIPart, type UIMessage } from "ai";
import { useConvex, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { CHECKOUT } from "@/lib/genie/checkout";
import { speak, stopSpeaking, useVoice } from "@/lib/useVoice";
import { CartBill } from "./CartBill";
import { OrderTracker } from "./OrderTracker";
import { newChatPath, PastChats } from "./PastChats";
import { resultOf, ToolTrace } from "./ToolTrace";

const textOf = (message: UIMessage) => message.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n").replaceAll("**", "").trim();
const toolsOf = (message: UIMessage) => message.parts.filter((p): p is DynamicToolUIPart => p.type === "dynamic-tool");

/** One conversation. The page gives each chat its own instance. */
export function Chat({ chatKey, initialMessages, suggestions, weather }: {
  chatKey: string;
  initialMessages: UIMessage[];
  suggestions: string[];
  weather: string | null;
}) {
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const spoken = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const convex = useConvex();
  const router = useRouter();
  const cart = useQuery(api.carts.view, {});

  const { messages, sendMessage, setMessages, status, error, stop, clearError } = useChat({
    messages: initialMessages,
    transport: new DefaultChatTransport({
      api: "/api/chat",
      // The server keeps the conversation, so only the new message goes up.
      prepareSendMessagesRequest: ({ messages: all }) => ({ body: { chat: chatKey, text: textOf(all[all.length - 1]) } }),
    }),
    onFinish: ({ message, isAbort, isError }) => {
      if (spoken.current && !isAbort && !isError) speak(textOf(message));
    },
  });
  const busy = status === "submitted" || status === "streaming";

  function send(text: string, viaVoice = false) {
    if (!text.trim() || busy) return;
    spoken.current = viaVoice;
    stopSpeaking();
    clearError();
    setNotice(null);
    setDraft("");
    setCartOpen(false);
    voice.cancel();
    void sendMessage({ text: text.trim() });
  }

  const voice = useVoice({ onText: setDraft, onDone: (text) => send(text, true), onError: setNotice });

  // The browser's Back button shows the page as it was, so fetch anything said since. While
  // Genie is replying, this screen is ahead of the saved copy and stays as it is.
  useEffect(() => {
    let here = true;
    convex.query(api.chats.load, { chat: chatKey }).then((saved) => {
      const latest: UIMessage[] = JSON.parse(saved?.messages ?? "[]");
      if (here) setMessages((shown) => (latest.length > shown.length ? latest : shown));
    }, () => {});
    return () => {
      here = false;
      spoken.current = false;
    };
  }, [convex, chatKey, setMessages]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  const lastId = messages.at(-1)?.id;
  const checkout = () => send(CHECKOUT);
  return (
    <div className="mx-auto grid min-h-0 w-full max-w-6xl flex-1 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8 lg:px-6">
      <main className="flex min-h-0 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 sm:px-6 lg:px-0" role="log" aria-label="Conversation with Genie">
          {messages.length === 0 && (
            <div className="pt-[8vh]">
              <h1 className="max-w-xl text-4xl sm:text-5xl">What do you feel like eating?</h1>
              <p className="mt-3 max-w-lg">Say it however you like, in English or Hinglish. Genie checks every dish against your diet and allergies, and orders only when you say yes.</p>
              <ul className="mt-6 flex max-w-xl flex-col items-start gap-2">
                {suggestions.map((s) => (
                  <li key={s}>
                    <button className="cursor-pointer rounded-md bg-paper px-4 py-2.5 text-left hover:bg-white" onClick={() => send(s)}>{s}</button>
                  </li>
                ))}
              </ul>
              {weather && (
                <p className="mt-4 text-sm text-ink-soft">
                  {weather} <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather by Open-Meteo</a>
                </p>
              )}
            </div>
          )}
          <ol className="flex flex-col gap-5">
            {messages.map((message) => (
              <li key={message.id}>
                {message.role === "user" ? (
                  <p className="ml-auto w-fit max-w-[85%] rounded-lg rounded-br-none bg-ink px-4 py-2 whitespace-pre-wrap text-white">{textOf(message)}</p>
                ) : (
                  <Reply message={message} working={busy && message.id === lastId} canConfirm={!busy && message.id === lastId} onSay={send} />
                )}
              </li>
            ))}
          </ol>
          {status === "submitted" && <p role="status" className="mt-5 text-ink-soft">Genie is thinking</p>}
          {(error || notice) && <p role="alert" className="mt-5 rounded-md bg-paper p-3 text-beet">{error?.message || notice}</p>}
          <div ref={end} className="h-6" />
        </div>

        <form
          className="px-4 pb-4 sm:px-6 lg:px-0"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <div className="flex items-end gap-2 rounded-lg bg-paper p-2 focus-within:outline-3 focus-within:outline-ink">
            <textarea
              aria-label="Message Genie"
              className="field-sizing-content max-h-32 min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 outline-none placeholder:text-ink-soft"
              placeholder={voice.listening ? "Listening" : "Tell Genie what you want"}
              rows={1}
              maxLength={1000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(draft);
                }
              }}
            />
            {voice.supported && (
              <button type="button" onClick={voice.toggle} disabled={busy} aria-pressed={voice.listening} className="button-quiet aria-pressed:bg-haldi">
                {voice.listening ? "Done" : "Speak"}
              </button>
            )}
            {busy ? (
              <button type="button" className="button" onClick={() => void stop()}>Stop</button>
            ) : (
              <button className="button" disabled={!draft.trim()}>Send</button>
            )}
          </div>
          <div className="flex min-h-11 items-center justify-between">
            <div className="flex gap-5">
              <PastChats openKey={chatKey} disabled={busy} />
              {messages.length > 0 && (
                <button type="button" className="link cursor-pointer" disabled={busy} onClick={() => router.push(newChatPath())}>New chat</button>
              )}
            </div>
            <button type="button" className="link cursor-pointer lg:hidden" aria-expanded={cartOpen} onClick={() => setCartOpen(!cartOpen)}>
              {cartOpen ? "Hide the cart" : cart?.itemCount ? `Cart, ₹${cart.total}` : "Cart"}
            </button>
          </div>
        </form>
        {cartOpen && <div className="max-h-[50dvh] shrink-0 overflow-y-auto px-4 pb-4 sm:px-6 lg:hidden"><CartBill onCheckout={checkout} busy={busy} /></div>}
      </main>
      <aside className="hidden overflow-y-auto pb-6 lg:block">
        <CartBill onCheckout={checkout} busy={busy} />
      </aside>
    </div>
  );
}

function Reply({ message, working, canConfirm, onSay }: {
  message: UIMessage;
  working: boolean;
  canConfirm: boolean;
  onSay: (text: string) => void;
}) {
  const tools = toolsOf(message);
  const text = textOf(message);
  const preview = tools.map((t) => resultOf(t, "preview_order")).findLast(Boolean);
  const placing = tools.map((t) => resultOf(t, "place_order")).findLast(Boolean);
  const askAgain = placing?.status === "SECOND_CONFIRMATION_REQUIRED";

  return (
    <div className="flex flex-col items-start gap-3">
      <ToolTrace parts={tools} working={working && !text} />
      {preview && !placing && (
        <section aria-label="Order preview" className="bill w-full max-w-md px-5 pt-6 pb-4">
          <h2 className="text-lg">{preview.restaurant.name}</h2>
          <ul className="mt-2">
            {preview.items.map((item) => (
              <li key={`${item.dish_id}-${item.added_by ?? ""}`} className="flex justify-between gap-4">
                <span>{item.quantity} × {item.name}{item.added_by && ` for ${item.added_by}`}</span>
                <span className="tabular-nums">₹{item.line_total}</span>
              </li>
            ))}
          </ul>
          <p className="bill-rule mt-2 flex justify-between pt-2 text-xl font-bold"><span>Total</span><span className="tabular-nums">₹{preview.total}</span></p>
          <p className="text-ink-soft">To {preview.delivery_address}, in about {preview.eta_minutes} minutes</p>
          {preview.warnings.map((w) => <p key={w} className="mt-2 rounded bg-haldi px-3 py-1.5">{w}</p>)}
        </section>
      )}
      {text && <p className="max-w-prose whitespace-pre-wrap">{text}</p>}
      {!text && !working && !preview && !placing && <p className="text-ink-soft">Genie stopped before finishing. Say “go on” to continue.</p>}
      {placing?.order && <OrderTracker orderId={placing.order.order_id} />}
      {canConfirm && (preview || askAgain) && !placing?.order && (
        <div className="flex gap-2">
          <button className="button" onClick={() => onSay(askAgain ? "Yes, I'm sure. Place the order." : "Yes, place the order.")}>
            {askAgain ? "Yes, I'm sure" : "Yes, place the order"}
          </button>
          <button className="button-quiet" onClick={() => onSay("No, don't order this.")}>Not this</button>
        </div>
      )}
    </div>
  );
}
