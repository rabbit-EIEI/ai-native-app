"use client"

import { useEffect, useState } from "react"
import {
  Users, MessageCircle, RefreshCw, Power, PowerOff, Plus,
  X, CheckCircle, XCircle, Clock,
} from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"

interface LineGroup {
  id: string
  groupId: string
  groupName: string | null
  active: boolean
  joinedAt: string
  updatedAt: string
}

export default function LineGroupsContent() {
  const [groups, setGroups] = useState<LineGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)
  const [newGroupId, setNewGroupId] = useState("")
  const [newGroupName, setNewGroupName] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [formError, setFormError] = useState("")

  const fetchGroups = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/line/groups")
      if (res.ok) {
        setGroups(await res.json())
      }
    } catch (error) {
      console.error("Failed to fetch LINE groups:", error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchGroups()
  }, [])

  const toggleActive = async (group: LineGroup) => {
    setTogglingId(group.id)
    try {
      const res = await fetch(`/api/line/groups/${group.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !group.active }),
      })
      if (res.ok) {
        setGroups((prev) =>
          prev.map((g) =>
            g.id === group.id ? { ...g, active: !g.active } : g
          )
        )
      }
    } catch (error) {
      console.error("Failed to toggle group:", error)
    } finally {
      setTogglingId(null)
    }
  }

  const handleAddGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newGroupId.trim()) {
      setFormError("กรุณากรอก Group ID")
      return
    }

    setSubmitting(true)
    setFormError("")
    try {
      const res = await fetch("/api/line/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: newGroupId.trim(),
          groupName: newGroupName.trim() || null,
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "ไม่สามารถเพิ่มกลุ่มได้")
      }

      setNewGroupId("")
      setNewGroupName("")
      setShowAddModal(false)
      await fetchGroups()
    } catch (error: unknown) {
      setFormError(
        error instanceof Error ? error.message : "เกิดข้อผิดพลาด"
      )
    } finally {
      setSubmitting(false)
    }
  }

  const activeCount = groups.filter((g) => g.active).length
  const inactiveCount = groups.filter((g) => !g.active).length

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            LINE Groups
          </h2>
          <p className="text-muted-foreground mt-1">
            จัดการกลุ่ม LINE ที่ Bot เข้าร่วม — เปิด/ปิดการแจ้งเตือน Lead
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchGroups}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            รีเฟรช
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError("")
              setShowAddModal(true)
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            เพิ่มกลุ่ม
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-2 flex flex-row items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">กลุ่มทั้งหมด</p>
              <p className="text-2xl font-bold mt-1">{groups.length}</p>
            </div>
            <div className="h-10 w-10 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-2 flex flex-row items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">เปิดแจ้งเตือน</p>
              <p className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                {activeCount}
              </p>
            </div>
            <div className="h-10 w-10 rounded-full bg-emerald-50 dark:bg-emerald-900/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <CheckCircle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-2 flex flex-row items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">ปิดแจ้งเตือน</p>
              <p className="text-2xl font-bold mt-1 text-gray-500 dark:text-gray-400">
                {inactiveCount}
              </p>
            </div>
            <div className="h-10 w-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-500 dark:text-gray-400">
              <XCircle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Info Box */}
      <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/30 p-4 text-sm text-blue-800 dark:text-blue-200 flex items-start gap-3">
        <MessageCircle className="h-5 w-5 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
        <div>
          <p className="font-medium">วิธีเพิ่มกลุ่ม LINE อัตโนมัติ</p>
          <p className="text-xs mt-1 text-blue-700/90 dark:text-blue-300/80">
            เพียงเชิญ LINE Bot เข้ากลุ่ม LINE ระบบจะดึงชื่อกลุ่มและบันทึก Group ID
            ลงฐานข้อมูลให้อัตโนมัติ หรือกดปุ่ม &ldquo;เพิ่มกลุ่ม&rdquo; เพื่อกรอก Group ID ด้วยตนเอง
          </p>
        </div>
      </div>

      {/* Group Cards */}
      {loading ? (
        <div className="py-12 text-center text-sm text-muted-foreground">
          กำลังโหลดข้อมูลกลุ่ม LINE...
        </div>
      ) : groups.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            ยังไม่มีกลุ่ม LINE ในระบบ — เชิญ Bot เข้ากลุ่มหรือกด &ldquo;เพิ่มกลุ่ม&rdquo; ด้านบนได้เลยครับ
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groups.map((group) => (
            <Card key={group.id}>
              <CardContent className="pt-2 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-base text-gray-900 dark:text-gray-100 truncate">
                      {group.groupName || "กลุ่ม LINE (ไม่ระบุชื่อ)"}
                    </h3>
                    <p className="text-xs font-mono text-muted-foreground break-all mt-0.5">
                      {group.groupId}
                    </p>
                  </div>

                  <span
                    className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${
                      group.active
                        ? "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300"
                        : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400"
                    }`}
                  >
                    {group.active ? "เปิดแจ้งเตือน" : "ปิดแจ้งเตือน"}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-gray-800">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      เข้าร่วม:{" "}
                      {new Date(group.joinedAt).toLocaleString("th-TH")}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={togglingId === group.id}
                    onClick={() => toggleActive(group)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-50 cursor-pointer ${
                      group.active
                        ? "border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        : "bg-emerald-600 hover:bg-emerald-700 text-white"
                    }`}
                  >
                    {group.active ? (
                      <>
                        <PowerOff className="h-3.5 w-3.5" />
                        ปิดแจ้งเตือน
                      </>
                    ) : (
                      <>
                        <Power className="h-3.5 w-3.5" />
                        เปิดแจ้งเตือน
                      </>
                    )}
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Add Group Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                เพิ่มกลุ่ม LINE ด้วยตนเอง
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddGroup} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Group ID *
                </label>
                <input
                  type="text"
                  value={newGroupId}
                  onChange={(e) => setNewGroupId(e.target.value)}
                  required
                  placeholder="เช่น C1234567890abcdef..."
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  ชื่อกลุ่ม (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="เช่น ทีมขาย / แจ้งเตือน Lead"
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {formError && (
                <p className="text-xs text-red-500">{formError}</p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "กำลังบันทึก..." : "บันทึก"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
