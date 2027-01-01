import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ContactForm } from "@/components/contact-form";
import { loadConnection } from "@/lib/connection-store";

export const metadata: Metadata = { title: "Send us a message", description: null, robots: { index: false } };

async function Form({ params, searchParams }: PageProps<"/form/[id]">) {
  const connection = await loadConnection((await params).id);
  if (!connection) notFound();
  return <ContactForm id={connection.id} alreadySent={(await searchParams).sent === "1"} />;
}

export default function FormPage(props: PageProps<"/form/[id]">) {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <Suspense>
        <Form {...props} />
      </Suspense>
    </main>
  );
}
