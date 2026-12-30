"use client"

import { useState, useEffect, useCallback } from "react"
import { useSession } from "@/lib/auth-client"
import { useRouter } from "next/navigation"
import { X, Loader2, CheckCircle, AlertCircle } from "lucide-react"
import FileUpload from "@/components/knowledge/FileUpload"

interface KnowledgeDocument {
  id: string
  title: string
  content: string
  source: string | null
  fileType: string | null
  fileSize: number | null
  visibility: "public" | "internal"
  isIndexed: boolean
  createdAt: string
  updatedAt: string
}

export default function KnowledgeBase() {
  const { data: session, isPending } = useSession()
  const router = useRouter()
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([])
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeDocument | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | "public" | "internal">("all")
  const [isLoading, setIsLoading] = useState(true)
  const [mode, setMode] = useState<"view" | "new" | "edit">("view")
  const [formData, setFormData] = useState<{
    title: string
    content: string
    visibility: "public" | "internal"
  }>({ title: "", content: "", visibility: "public" })
  const [isSaving, setIsSaving] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isIndexing, setIsIndexing] = useState(false)
  const [showSuccessModal, setShowSuccessModal] = useState(false)
  const [successMessage, setSuccessMessage] = useState("")
  const [errorMessage, setErrorMessage] = useState("")

  // Redirect ถ้าไม่ได้ล็อกอิน
  useEffect(() => {
    if (!isPending && !session) router.push("/auth/signin")
  }, [session, isPending, router])

  // โหลดเอกสาร
  const loadDocuments = useCallback(async () => {
    setIsLoading(true)
    try {
      const qs = new URLSearchParams()
      if (searchQuery) qs.set("search", searchQuery)
      if (visibilityFilter !== "all") qs.set("visibility", visibilityFilter)
      const params = qs.toString() ? `?${qs.toString()}` : ""
      const res = await fetch(`/api/knowledge${params}`)
      const data = (await res.json()) as {
        documents?: KnowledgeDocument[]
        error?: string
      }
      if (!res.ok) {
        setErrorMessage(data.error || "ไม่สามารถโหลดรายการเอกสารได้")
      } else {
        setDocuments(data.documents || [])
      }
    } catch (error) {
      console.error("Failed to load documents:", error)
      setErrorMessage("ไม่สามารถโหลดรายการเอกสารได้")
    } finally {
      setIsLoading(false)
    }
  }, [searchQuery, visibilityFilter])

  useEffect(() => {
    loadDocuments()
  }, [loadDocuments])

  // สร้าง/แก้ไขเอกสาร
  async function handleSave() {
    if (!formData.title.trim() || !formData.content.trim()) return
    setIsSaving(true)
    setErrorMessage("")

    try {
      const url = mode === "edit" ? `/api/knowledge/${selectedDoc?.id}` : "/api/knowledge"
      const method = mode === "edit" ? "PUT" : "POST"

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      })

      const data = (await res.json()) as {
        document?: KnowledgeDocument
        error?: string
      }

      if (res.ok && data.document) {
        setMode("view")
        setSelectedDoc(data.document)
        await loadDocuments()
      } else {
        setErrorMessage(data.error || "บันทึกเอกสารไม่สำเร็จ")
      }
    } catch (error) {
      console.error("Save failed:", error)
      setErrorMessage("เกิดข้อผิดพลาดในการบันทึกเอกสาร")
    } finally {
      setIsSaving(false)
    }
  }

  // ลบเอกสาร
  async function handleDelete(id: string) {
    setIsDeleting(true)
    setErrorMessage("")
    try {
      const res = await fetch(`/api/knowledge/${id}`, { method: "DELETE" })
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        setErrorMessage(data?.error || "ลบเอกสารไม่สำเร็จ")
        return
      }
      setSelectedDoc(null)
      setShowDeleteModal(false)
      await loadDocuments()
    } catch (error) {
      console.error("Delete failed:", error)
      setErrorMessage("เกิดข้อผิดพลาดในการลบเอกสาร")
    } finally {
      setIsDeleting(false)
    }
  }

  // Index เข้า Vector DB
  async function handleIndex(id: string) {
    setIsIndexing(true)
    setErrorMessage("")
    try {
      const res = await fetch(`/api/knowledge/${id}/index`, { method: "POST" })
      const data = (await res.json()) as { message?: string; error?: string }
      if (res.ok) {
        setSuccessMessage(data.message || "Index เข้า Vector DB สำเร็จ")
        setShowSuccessModal(true)
        await loadDocuments()
        if (selectedDoc?.id === id) {
          setSelectedDoc({ ...selectedDoc, isIndexed: true })
        }
      } else {
        setErrorMessage(data.error || "ไม่สามารถ Index เอกสารได้")
      }
    } catch (error) {
      console.error("Index failed:", error)
      setErrorMessage("เกิดข้อผิดพลาดระหว่างการ Index เอกสาร")
    } finally {
      setIsIndexing(false)
    }
  }

  return (
    <div className="flex h-[calc(100vh-7rem)] rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 overflow-hidden">
      {/* Sidebar */}
      <div className="w-72 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700 flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between mb-3">
            <h1 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
              📚 Knowledge Base
            </h1>
            <button
              type="button"
              onClick={() => {
                setMode("new")
                setFormData({ title: "", content: "", visibility: "public" })
                setSelectedDoc(null)
                setErrorMessage("")
              }}
              className="bg-blue-600 text-white text-sm px-3 py-1.5 rounded-lg hover:bg-blue-700 transition flex items-center gap-1 cursor-pointer"
            >
              + Add
            </button>
          </div>
          <input
            type="text"
            placeholder="Search documents..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder:text-gray-500"
          />
          <div className="flex gap-1.5 mt-2.5">
            {(
              [
                { key: "all", label: "ทั้งหมด" },
                { key: "public", label: "Public" },
                { key: "internal", label: "Internal" },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setVisibilityFilter(item.key)}
                className={`flex-1 py-1 text-xs font-medium rounded-md transition cursor-pointer ${
                  visibilityFilter === item.key
                    ? item.key === "internal"
                      ? "bg-amber-600 text-white"
                      : "bg-blue-600 text-white"
                    : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Document List */}
        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center justify-center py-8 text-gray-400">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : documents.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-gray-400 dark:text-gray-500">
              ยังไม่มีเอกสารในระบบ
            </div>
          ) : (
            documents.map((doc) => (
              <button
                type="button"
                key={doc.id}
                onClick={() => {
                  setSelectedDoc(doc)
                  setMode("view")
                  setErrorMessage("")
                }}
                className={`w-full text-left px-4 py-3 border-b border-gray-100 dark:border-gray-800 hover:bg-blue-50 dark:hover:bg-gray-800 transition cursor-pointer ${
                  selectedDoc?.id === doc.id
                    ? "bg-blue-50 dark:bg-gray-800 border-l-4 border-l-blue-600"
                    : ""
                }`}
              >
                <h3 className="font-medium text-gray-900 dark:text-gray-100 text-sm truncate">
                  {doc.title}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">
                  {doc.content}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  <span
                    className={`text-[11px] font-medium px-1.5 py-0.5 rounded ${
                      doc.visibility === "internal"
                        ? "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300"
                        : "bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300"
                    }`}
                  >
                    {doc.visibility === "internal" ? "🔒 Internal" : "🌐 Public"}
                  </span>
                  {doc.isIndexed && (
                    <span className="text-[11px] bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-1.5 py-0.5 rounded">
                      ✓ Indexed
                    </span>
                  )}
                </div>
                <span className="block text-[11px] text-gray-400 mt-1">
                  Updated {new Date(doc.updatedAt).toLocaleDateString("th-TH")}
                </span>
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-gray-200 dark:border-gray-700 text-xs text-gray-500 dark:text-gray-400">
          ✨ {documents.length} documents for AI
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {errorMessage && (
          <div className="mx-6 mt-4 flex items-center justify-between gap-2 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-2.5 text-sm text-red-700 dark:text-red-400">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorMessage}
            </span>
            <button
              type="button"
              onClick={() => setErrorMessage("")}
              className="text-red-500 hover:text-red-700 cursor-pointer"
              aria-label="ปิดข้อความแจ้งเตือน"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {mode === "view" && selectedDoc ? (
          /* Document Detail View */
          <>
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b dark:border-gray-700 bg-white dark:bg-gray-900">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white truncate">
                    {selectedDoc.title}
                  </h2>
                  <span
                    className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-full ${
                      selectedDoc.visibility === "internal"
                        ? "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300"
                        : "bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300"
                    }`}
                  >
                    {selectedDoc.visibility === "internal" ? "🔒 Internal" : "🌐 Public"}
                  </span>
                </div>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Last updated: {new Date(selectedDoc.updatedAt).toLocaleString("th-TH")}
                  {selectedDoc.source && ` • Source: ${selectedDoc.source}`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleIndex(selectedDoc.id)}
                  disabled={isIndexing}
                  className={`text-sm px-4 py-2 text-white rounded-lg transition disabled:opacity-50 flex items-center gap-2 cursor-pointer ${
                    selectedDoc.isIndexed
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-green-600 hover:bg-green-700"
                  }`}
                >
                  {isIndexing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      กำลัง Index...
                    </>
                  ) : selectedDoc.isIndexed ? (
                    "🔄 Re-index"
                  ) : (
                    "🧠 Index to AI"
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(true)}
                  className="text-sm px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition flex items-center gap-1 cursor-pointer"
                >
                  🗑 Delete
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("edit")
                    setFormData({
                      title: selectedDoc.title,
                      content: selectedDoc.content,
                      visibility: selectedDoc.visibility === "internal" ? "internal" : "public",
                    })
                    setErrorMessage("")
                  }}
                  className="text-sm px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition flex items-center gap-1 cursor-pointer"
                >
                  ✏️ Edit
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <div className="max-w-3xl mx-auto bg-white dark:bg-gray-800 rounded-xl border dark:border-gray-700 p-6">
                <p className="text-gray-800 dark:text-gray-200 whitespace-pre-wrap leading-relaxed">
                  {selectedDoc.content}
                </p>
              </div>
            </div>
          </>
        ) : mode === "new" || mode === "edit" ? (
          /* New/Edit Document Form */
          <>
            <div className="flex items-center justify-between px-6 py-4 border-b dark:border-gray-700 bg-white dark:bg-gray-900">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                {mode === "new" ? "New Document" : "Edit Document"}
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode("view")
                    setErrorMessage("")
                  }}
                  className="text-sm px-4 py-2 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition text-gray-700 dark:text-gray-300 cursor-pointer"
                >
                  ✕ Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving || !formData.title.trim() || !formData.content.trim()}
                  className="text-sm px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? "Saving..." : "💾 Save"}
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <div className="max-w-3xl mx-auto space-y-4">
                {/* Visibility Selector */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    สิทธิ์การเข้าถึงเอกสาร (Visibility)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({ ...formData, visibility: "public" })
                      }
                      className={`text-left p-3 rounded-lg border transition cursor-pointer ${
                        formData.visibility === "public"
                          ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40 ring-2 ring-sky-500/30"
                          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700/50"
                      }`}
                    >
                      <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                        🌐 Public (สาธารณะ)
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        แสดงให้ลูกค้าหน้าเว็บ, LINE Bot และทุก Role ถามได้
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setFormData({ ...formData, visibility: "internal" })
                      }
                      className={`text-left p-3 rounded-lg border transition cursor-pointer ${
                        formData.visibility === "internal"
                          ? "border-amber-500 bg-amber-50 dark:bg-amber-950/40 ring-2 ring-amber-500/30"
                          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700/50"
                      }`}
                    >
                      <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                        🔒 Internal (ภายในองค์กร)
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        ถามได้เฉพาะ Admin และ Manager บนหน้า /chat เท่านั้น
                      </p>
                    </button>
                  </div>
                </div>

                {/* File Upload (เฉพาะ mode new) */}
                {mode === "new" && (
                  <>
                    <div className="mb-6">
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        อัปโหลดไฟล์ (ไม่จำเป็น)
                      </label>
                      <FileUpload
                        visibility={formData.visibility}
                        onUploadSuccess={() => {
                          loadDocuments()
                          setMode("view")
                        }}
                      />
                    </div>

                    <div className="flex items-center gap-4 my-4">
                      <hr className="flex-1 dark:border-gray-700" />
                      <span className="text-sm text-gray-400 dark:text-gray-500">
                        หรือ พิมพ์เนื้อหาโดยตรง
                      </span>
                      <hr className="flex-1 dark:border-gray-700" />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Title
                  </label>
                  <input
                    type="text"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                    placeholder="ชื่อเอกสาร"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Content
                  </label>
                  <textarea
                    value={formData.content}
                    onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                    rows={15}
                    className="w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none resize-y bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                    placeholder="เนื้อหาเอกสาร..."
                  />
                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                    Tip: Include FAQs, product information, policies, and common answers that AI can use to respond to customers.
                  </p>
                </div>
              </div>
            </div>
          </>
        ) : (
          /* Empty State */
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="text-center">
              <div className="text-6xl mb-4">📚</div>
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
                Knowledge Base
              </h2>
              <p className="text-gray-500 dark:text-gray-400 mb-6 max-w-md">
                Add documents to train AI for auto-replying to customer questions.
                The AI will use this knowledge to provide accurate answers.
              </p>
              <button
                type="button"
                onClick={() => {
                  setMode("new")
                  setFormData({ title: "", content: "", visibility: "public" })
                  setErrorMessage("")
                }}
                className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition flex items-center gap-2 mx-auto cursor-pointer"
              >
                + Add First Document
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Success Modal */}
      {showSuccessModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setShowSuccessModal(false)}
          />
          <div className="relative w-full max-w-md rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 shadow-2xl mx-4">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-green-600" />
                Index สำเร็จ
              </h3>
              <button
                type="button"
                onClick={() => setShowSuccessModal(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div className="rounded-lg border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 p-3">
                <p className="text-sm text-green-700 dark:text-green-400">
                  ✅ {successMessage}
                </p>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                AI Chatbot สามารถค้นหาข้อมูลจากเอกสารนี้ได้แล้ว
              </p>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowSuccessModal(false)}
                  className="h-9 rounded-md bg-green-600 px-4 text-sm font-medium text-white shadow hover:bg-green-700 transition-colors cursor-pointer"
                >
                  ตกลง
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && selectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setShowDeleteModal(false)}
          />
          <div className="relative w-full max-w-md rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 shadow-2xl mx-4">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                ลบเอกสาร — {selectedDoc.title}
              </h3>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-3">
                <p className="text-sm text-red-700 dark:text-red-400">
                  ⚠️ การลบเอกสารจะไม่สามารถกู้คืนได้
                  ข้อมูลและ Vector Index ที่เกี่ยวข้องจะถูกลบถาวร
                </p>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                คุณแน่ใจหรือไม่ที่จะลบ{" "}
                <strong className="text-gray-900 dark:text-gray-100">
                  {selectedDoc.title}
                </strong>
                ?
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  disabled={isDeleting}
                  className="h-9 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-4 text-sm font-medium shadow-sm hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors cursor-pointer disabled:opacity-50 text-gray-700 dark:text-gray-300"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(selectedDoc.id)}
                  disabled={isDeleting}
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-red-600 px-4 text-sm font-medium text-white shadow hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
                  ลบเอกสาร
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
