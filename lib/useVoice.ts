"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/** The part of the Web Speech API we use. TypeScript's DOM types don't include it. */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onend: () => void;
  onerror: (event: { error: string }) => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const recogniser = () => {
  const w = window as unknown as SpeechWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const never = () => () => {};

function drop(active: { current: Recognition | null }) {
  if (active.current) active.current.onresult = active.current.onend = active.current.onerror = () => {};
  active.current?.abort();
  active.current = null;
}

/** Speech in, through the browser's recogniser. Indian English also copes with Hinglish. */
export function useVoice({ onText, onDone, onError }: {
  onText: (text: string) => void;
  onDone: (text: string) => void;
  onError: (message: string) => void;
}) {
  const [listening, setListening] = useState(false);
  const active = useRef<Recognition | null>(null);
  const supported = useSyncExternalStore(never, () => recogniser() !== undefined, () => false);

  // Leaving the page turns the microphone off and drops whatever was half heard.
  useEffect(() => () => {
    drop(active);
    stopSpeaking();
  }, []);

  function cancel() {
    drop(active);
    setListening(false);
  }

  function toggle() {
    if (active.current) return active.current.stop();
    const Recogniser = recogniser();
    if (!Recogniser) return;
    const recognition = new Recogniser();
    let heard = "";
    recognition.lang = "en-IN";
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      heard = Array.from(results, (r) => r[0].transcript).join(" ").trim();
      onText(heard);
    };
    recognition.onerror = ({ error }) => {
      if (error === "not-allowed") onError("Allow the microphone in your browser to talk to Genie.");
      else if (error !== "aborted" && error !== "no-speech") onError("Couldn't hear that. Try again, or type it.");
    };
    recognition.onend = () => {
      active.current = null;
      setListening(false);
      if (heard) onDone(heard);
    };
    active.current = recognition;
    setListening(true);
    recognition.start();
  }

  return { supported, listening, toggle, cancel };
}

/** Speech out. Reads a reply aloud in an Indian voice when the device has one. */
export function speak(text: string) {
  if (!("speechSynthesis" in window) || !text) return;
  const utterance = new SpeechSynthesisUtterance(text.replaceAll("₹", "rupees "));
  utterance.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
  utterance.voice = speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-") === utterance.lang) ?? null;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}
export const stopSpeaking = () => {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
};
