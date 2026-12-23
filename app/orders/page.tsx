import type { Metadata } from "next";
import { OrderList } from "@/components/OrderList";
import { Page } from "@/components/Page";

export const metadata: Metadata = { title: "Orders" };

export default function Orders() {
  return (
    <Page title="Orders">
      <OrderList />
    </Page>
  );
}
