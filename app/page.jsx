import { Suspense } from "react";
import { ChatForm } from "@/components/chat-form";
import { PostLoginRedirect } from "@/components/PostLoginRedirect";
import { BillingSuccessHandler } from "@/components/BillingSuccessHandler";

export default function Page() {
  return (
    <>
      <Suspense fallback={null}>
        <BillingSuccessHandler />
      </Suspense>
      <PostLoginRedirect />
      <ChatForm />
    </>
  );
}
