import { searchDocuments } from "@/lib/vector-search"
import { auth } from "@/lib/auth"
import { canAccessInternalDocs, DocumentVisibility } from "@/lib/rbac"
import { headers } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

export async function POST(request: NextRequest) {
  try {
    const session = await auth.api
      .getSession({ headers: await headers() })
      .catch(() => null)

    const allowedVisibilities: DocumentVisibility[] =
      session && canAccessInternalDocs(session.user.role)
        ? ["public", "internal"]
        : ["public"]

    const { query, topK = 5 } = await request.json()

    if (!query || typeof query !== "string" || !query.trim()) {
      return NextResponse.json(
        { error: "Missing 'query' parameter" },
        { status: 400 }
      )
    }

    const parsedTopK = Math.max(1, Math.floor(Number(topK) || 5))
    const results = await searchDocuments(
      query.trim(),
      parsedTopK,
      0.3,
      allowedVisibilities
    )

    return NextResponse.json({
      query,
      results: results.map((r) => ({
        id: r.id,
        content: r.content,
        metadata: r.metadata,
        similarity: Math.round(Number(r.similarity) * 100) / 100,
      })),
      totalResults: results.length,
    })
  } catch (error: unknown) {
    console.error("Search error:", error)
    const message =
      error instanceof Error ? error.message : "Internal server error"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
