import ChatContent from "@/app/(main)/chat/ChatContent"
import { auth } from "@/lib/auth"
import { canAccessFullChat } from "@/lib/rbac"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { Metadata } from "next"

export const metadata: Metadata = {
  title: "AI Chat",
  description:
    "AI Chat — ระบบแชท AI ครบวงจร รองรับ Session Management, Memory (server-side history), Streaming (SSE), และ Chat History Sidebar ที่ใช้งานง่ายและมีประสิทธิภาพ เหมาะสำหรับการสร้างแชทบอท, ผู้ช่วยส่วนตัว, หรือระบบตอบคำถามอัจฉริยะ",
  keywords: [
    "AI Chat",
    "แชท AI",
    "AI Native App",
    "ศูนย์กลางการจัดการ",
    "Knowledge Base",
    "สถิติการใช้งาน",
    "ระบบจัดการ AI",
  ],
}

export default async function ChatPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session) {
    redirect("/auth/signin")
  }

  if (!canAccessFullChat(session.user.role)) {
    redirect("/dashboard")
  }

  return <ChatContent />
}
