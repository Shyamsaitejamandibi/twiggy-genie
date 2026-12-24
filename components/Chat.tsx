"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type DynamicToolUIPart, type UIMessage } from "ai";
import { useConvex, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";
import { speak, stopSpeaking, useVoice } from "@/lib/useVoice";
import { CartBill } from "./CartBill";
import { OrderTracker } from "./OrderTracker";
import { PastChats } from "./PastChats";
import { resultOf, ToolTrace } from "./ToolTrace";

const textOf = (message: UIMessage) => message.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n").replaceAll("**", "").trim();
const toolsOf = (message: UIMessage) => message.parts.filter((p): p is DynamicToolUIPart => p.type === "dynamic-tool");

/** Keeps the address in step without a page load, so a refresh reopens the same chat. */
const showInAddress = (key: string | null) => window.history.replaceState(null, "", `/?chat=${key ?? "new"}`);

export function Chat({ initial, suggestions }: { initial: { key: string; messages: UIMessage[] } | null; suggestions: string[] }) {
  /** Null until the first message of a new chat. */
  const [chatKey, setChatKey] = useState(initial?.key ?? null);
  const [listOpen, setListOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const spoken = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const convex = useConvex();
  const cart = useQuery(api.carts.view, {});

  const { messages, sendMessage, setMessages, status, error, stop, clearError } = useChat({
    messages: initial?.messages,
    transport: new DefaultChatTransport({
      api: "/api/chat",
      // The server keeps the conversation, so only the new message goes up.
      prepareSendMessagesRequest: ({ messages: all, body }) => ({ body: { ...body, text: textOf(all[all.length - 1]) } }),
    }),
    onFinish: ({ message }) => {
      if (spoken.current) speak(textOf(message));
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
    const chat = chatKey ?? crypto.randomUUID();
    if (!chatKey) show(chat);
    void sendMessage({ text: text.trim() }, { body: { chat } });
  }

  function show(key: string | null) {
    setChatKey(key);
    showInAddress(key);
  }

  function startNew() {
    stopSpeaking();
    clearError();
    setNotice(null);
    setMessages([]);
    show(null);
  }

  async function openChat(key: string) {
    try {
      const chat = await convex.query(api.chats.load, { chat: key });
      startNew();
      if (!chat) return setNotice("That chat was deleted.");
      setMessages(JSON.parse(chat.messages));
      show(key);
    } catch (e) {
      setNotice(messageOf(e));
    }
  }

  const voice = useVoice({ onText: setDraft, onDone: (text) => send(text, true), onError: setNotice });

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  const lastId = messages.at(-1)?.id;
  const checkout = () => send("I'm ready to order what's in my cart.");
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
              <button type="button" className="link cursor-pointer" disabled={busy} onClick={() => setListOpen(true)}>Past chats</button>
              {messages.length > 0 && <button type="button" className="link cursor-pointer" disabled={busy} onClick={startNew}>New chat</button>}
            </div>
            <button type="button" className="link cursor-pointer lg:hidden" aria-expanded={cartOpen} onClick={() => setCartOpen(!cartOpen)}>
              {cartOpen ? "Hide the cart" : cart?.itemCount ? `Cart, ₹${cart.total}` : "Cart"}
            </button>
          </div>
        </form>
        {cartOpen && <div className="max-h-[50dvh] shrink-0 overflow-y-auto px-4 pb-4 sm:px-6 lg:hidden"><CartBill onCheckout={checkout} busy={busy} /></div>}
        {listOpen && (
          <PastChats
            openKey={chatKey}
            onOpen={openChat}
            onDeleted={(key) => key === chatKey && startNew()}
            onClose={() => setListOpen(false)}
          />
        )}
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
              <li key={`${item.dish_id}-${item.added_by}`} className="flex justify-between gap-4">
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
