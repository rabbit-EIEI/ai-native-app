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

// GET — ดึงรายการกลุ่ม LINE ทั้งหมด (Admin เท่านั้น)
export async function GET() {
  const authCheck = await requireAdmin()
  if (authCheck.error) return authCheck.error

  const groups = await prisma.lineGroup.findMany({
    orderBy: { joinedAt: "desc" },
  })
  return NextResponse.json(groups)
}

// POST — เพิ่มกลุ่มด้วยมือ (Admin เท่านั้น)
export async function POST(request: NextRequest) {
  const authCheck = await requireAdmin()
  if (authCheck.error) return authCheck.error

  try {
    const body = await request.json().catch(() => null)
    const groupId =
      typeof body?.groupId === "string" ? body.groupId.trim() : ""
    const groupName =
      typeof body?.groupName === "string" && body.groupName.trim()
        ? body.groupName.trim()
        : null

    if (!groupId) {
      return NextResponse.json(
        { error: "กรุณาระบุ Group ID" },
        { status: 400 }
      )
    }

    const group = await prisma.lineGroup.upsert({
      where: { groupId },
      update: {
        active: true,
        ...(groupName ? { groupName } : {}),
      },
      create: {
        groupId,
        groupName,
        active: true,
      },
    })

    return NextResponse.json(group)
  } catch (error: unknown) {
    console.error("LINE Groups POST Error:", error)
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการบันทึกกลุ่ม LINE" },
      { status: 500 }
    )
  }
}
