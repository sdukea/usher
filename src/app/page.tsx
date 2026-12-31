import { FlowEditorLoader } from "@/components/flow-editor-loader";
import { hasDatabase } from "@/lib/db";

export default function Home() {
  return <FlowEditorLoader hosted={hasDatabase()} />;
}
