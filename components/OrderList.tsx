"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { OrderTracker } from "./OrderTracker";

export function OrderList() {
  const orders = useQuery(api.orders.list, {});
  if (!orders) return <div className="h-40" aria-busy="true" />;
  if (!orders.length) return <p>No orders yet. <Link className="link" href="/">Tell Genie what you feel like eating.</Link></p>;
  return (
    <ul className="flex flex-col gap-4">
      {orders.map((o) => <li key={o.id}><OrderTracker orderId={o.id} /></li>)}
    </ul>
  );
}
