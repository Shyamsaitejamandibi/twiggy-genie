import type { Metadata } from "next";
import { Page } from "@/components/Page";
import { ProfileForm } from "@/components/ProfileForm";

export const metadata: Metadata = { title: "Profile" };

export default function Profile() {
  return (
    <Page title="Your food profile" intro="Genie follows this for every order.">
      <ProfileForm />
    </Page>
  );
}
