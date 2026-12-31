"use client";

import dynamic from "next/dynamic";

export const FlowEditorLoader = dynamic(() => import("@/components/flow-editor"), { ssr: false });
