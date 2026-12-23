import type { Metadata } from "next";
import { ConnectPanel } from "@/components/ConnectPanel";
import { Page } from "@/components/Page";

export const metadata: Metadata = { title: "Connect an assistant" };

export default function Connect() {
  return (
    <Page
      title="Order from any assistant"
      intro="Twiggy works inside Claude, Cursor and anything else that speaks MCP. Your diet, allergies and budget apply there too."
    >
      <ConnectPanel />
    </Page>
  );
}
