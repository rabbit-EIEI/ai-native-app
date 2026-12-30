import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { canAccessFullChat } from "@/lib/rbac"
import { headers } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

// GET — ดึง messages ของ session
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  if (!canAccessFullChat(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params

  const chatSession = await prisma.chatSession.findUnique({
    where: { id, userId: session.user.id },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
      },
    },
  })

  if (!chatSession) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 })
  }

  return NextResponse.json({ session: chatSession })
}

// PUT — อัปเดต title ของ session
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  if (!canAccessFullChat(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  const body = await request.json().catch(() => null)
  const title = typeof body?.title === "string" ? body.title.trim() : ""

  if (!title) {
    return NextResponse.json(
      { error: "Title is required" },
      { status: 400 }
    )
  }

  const existing = await prisma.chatSession.findUnique({
    where: { id, userId: session.user.id },
    select: { id: true },
  })

  if (!existing) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 })
  }

  const chatSession = await prisma.chatSession.update({
    where: { id, userId: session.user.id },
    data: { title },
  })

  return NextResponse.json({ session: chatSession })
}

// DELETE — ลบ session พร้อม messages (Cascade)
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  if (!canAccessFullChat(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params

  const existing = await prisma.chatSession.findUnique({
    where: { id, userId: session.user.id },
    select: { id: true },
  })

  if (!existing) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 })
  }

  await prisma.chatSession.delete({
    where: { id, userId: session.user.id },
  })

  return NextResponse.json({ message: "Deleted" })
}
