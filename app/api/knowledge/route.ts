import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { isAdminRole, normalizeVisibility } from "@/lib/rbac"
import { headers } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

// GET — ดึงรายการเอกสารทั้งหมด (เฉพาะ Admin)
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (!isAdminRole(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const searchParams = request.nextUrl.searchParams
  const search = searchParams.get("search")?.trim() || ""
  const visibilityParam = searchParams.get("visibility")
  const visibilityFilter =
    visibilityParam === "public" || visibilityParam === "internal"
      ? visibilityParam
      : undefined

  const documents = await prisma.knowledgeDocument.findMany({
    where: {
      ...(visibilityFilter ? { visibility: visibilityFilter } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              { content: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
  })

  return NextResponse.json({ documents })
}

// POST — สร้างเอกสารใหม่ (เฉพาะ Admin)
export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (!isAdminRole(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { title, content, visibility } = await request.json()

  if (
    !title ||
    typeof title !== "string" ||
    !title.trim() ||
    !content ||
    typeof content !== "string" ||
    !content.trim()
  ) {
    return NextResponse.json(
      { error: "Title and content are required" },
      { status: 400 }
    )
  }

  const document = await prisma.knowledgeDocument.create({
    data: {
      title: title.trim(),
      content: content.trim(),
      fileType: "manual",
      visibility: normalizeVisibility(visibility),
      createdBy: session.user.id,
    },
  })

  return NextResponse.json({ document }, { status: 201 })
}
