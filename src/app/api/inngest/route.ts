import { serve } from "inngest/next";

import { inngest } from "@/inngest/client";
import { runWorkflow } from "@/inngest/run-workflow";

export const maxDuration = 60;

const { VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL } = process.env;
const serveOrigin = VERCEL_ENV === "production" ? `https://${VERCEL_PROJECT_PRODUCTION_URL}` : undefined;

export const { GET, POST, PUT } = serve({ client: inngest, functions: [runWorkflow], serveOrigin });
