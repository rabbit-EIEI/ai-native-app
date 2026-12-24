import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"

async function requireAdmin() {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    }
  }

  const roles = (session.user.role ?? "user")
    .split(",")
    .map((r: string) => r.trim())
  if (!roles.includes("admin")) {
    return {
      error: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    }
  }

  return { session }
}

// PATCH — เปิด/ปิดการแจ้งเตือนกลุ่ม LINE
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAdmin()
  if (authCheck.error) return authCheck.error

  try {
    const { id } = await params
    const body = await request.json().catch(() => null)

    if (typeof body?.active !== "boolean") {
      return NextResponse.json(
        { error: "ค่า active ต้องเป็น boolean (true/false)" },
        { status: 400 }
      )
    }

    const group = await prisma.lineGroup.update({
      where: { id },
      data: { active: body.active },
    })

    return NextResponse.json(group)
  } catch (error: unknown) {
    const err = error as { code?: string }
    if (err?.code === "P2025") {
      return NextResponse.json(
        { error: "ไม่พบกลุ่ม LINE นี้" },
        { status: 404 }
      )
    }
    console.error("LINE Group PATCH Error:", error)
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการอัปเดตกลุ่ม LINE" },
      { status: 500 }
    )
  }
}

// DELETE — ลบกลุ่ม LINE
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAdmin()
  if (authCheck.error) return authCheck.error

  try {
    const { id } = await params
    await prisma.lineGroup.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    const err = error as { code?: string }
    if (err?.code === "P2025") {
      return NextResponse.json(
        { error: "ไม่พบกลุ่ม LINE นี้" },
        { status: 404 }
      )
    }
    console.error("LINE Group DELETE Error:", error)
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการลบกลุ่ม LINE" },
      { status: 500 }
    )
  }
}
