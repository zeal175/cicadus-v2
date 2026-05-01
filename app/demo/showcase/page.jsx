import { redirect } from "next/navigation";
import { PUBLIC_DEMO_CONVERSATION_ID } from "@/lib/demo/publicDemoConfig";

/** Legacy slug → canonical demo conversation id */
export default function DemoShowcaseRedirectPage() {
  redirect(`/demo/${PUBLIC_DEMO_CONVERSATION_ID}`);
}
