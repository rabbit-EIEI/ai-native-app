import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { canAccessFullChat } from "@/lib/rbac"
import { headers } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

// GET - ดึง Chat Sessions ทั้งหมดของผู้ใช้
export async function GET() {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  if (!canAccessFullChat(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const chatSessions = await prisma.chatSession.findMany({
    where: { userId: session.user.id },
    orderBy: { updatedAt: "desc" },
    include: {
      messages: {
        take: 1,
        orderBy: { createdAt: "desc" },
      },
    },
  })

  return NextResponse.json({ sessions: chatSessions })
}

// POST - สร้าง Chat Session ใหม่
export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  if (!canAccessFullChat(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const title =
    typeof body?.title === "string" && body.title.trim()
      ? body.title.trim()
      : "สนทนาใหม่"

  const chatSession = await prisma.chatSession.create({
    data: {
      userId: session.user.id,
      title,
    },
  })

  return NextResponse.json({ session: chatSession })
}
