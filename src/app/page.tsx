"use client";

import dynamic from "next/dynamic";

const FlowEditor = dynamic(() => import("@/components/flow-editor"), { ssr: false });

export default function Home() {
  return <FlowEditor />;
}
