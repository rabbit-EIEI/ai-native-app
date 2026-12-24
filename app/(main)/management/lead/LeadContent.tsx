"use client"

import { useEffect, useState } from "react"
import {
  Search,
  Users,
  UserPlus,
  UserCheck,
  Star,
  Mail,
  Phone,
  Building2,
  Sparkles,
  Clock,
  RefreshCw,
  Eye,
  X,
} from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"

interface Lead {
  id: string
  name: string
  email: string
  phone: string | null
  company: string | null
  interest: string | null
  source: string
  status: string
  createdAt: string
  updatedAt: string
}

const statusConfig: Record<
  string,
  { label: string; color: string; bg: string; dotColor: string }
> = {
  new: {
    label: "ใหม่",
    color: "text-blue-700 dark:text-blue-300",
    bg: "bg-blue-50 dark:bg-blue-900/30",
    dotColor: "bg-blue-500",
  },
  contacted: {
    label: "ติดต่อแล้ว",
    color: "text-yellow-700 dark:text-yellow-300",
    bg: "bg-yellow-50 dark:bg-yellow-900/30",
    dotColor: "bg-yellow-500",
  },
  qualified: {
    label: "มีศักยภาพ",
    color: "text-emerald-700 dark:text-emerald-300",
    bg: "bg-emerald-50 dark:bg-emerald-900/30",
    dotColor: "bg-emerald-500",
  },
  converted: {
    label: "เป็นลูกค้าแล้ว",
    color: "text-purple-700 dark:text-purple-300",
    bg: "bg-purple-50 dark:bg-purple-900/30",
    dotColor: "bg-purple-500",
  },
}

const interestLabels: Record<string, string> = {
  "ai-chatbot": "AI Chatbot สำหรับองค์กร",
  "web-development": "พัฒนาเว็บไซต์",
  consulting: "ที่ปรึกษา IT",
  training: "อบรมบุคลากร",
}

export default function LeadContent() {
  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterStatus, setFilterStatus] = useState("all")
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const fetchLeads = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/leads")
      if (res.ok) {
        setLeads(await res.json())
      }
    } catch (error) {
      console.error("Failed to fetch leads:", error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchLeads()
  }, [])

  const updateStatus = async (leadId: string, newStatus: string) => {
    setUpdatingId(leadId)
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      })
      if (res.ok) {
        setLeads((prev) =>
          prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l))
        )
        setSelectedLead((prev) =>
          prev && prev.id === leadId ? { ...prev, status: newStatus } : prev
        )
      }
    } catch (error) {
      console.error("Failed to update lead status:", error)
    } finally {
      setUpdatingId(null)
    }
  }

  const filteredLeads = leads.filter((lead) => {
    const q = searchQuery.toLowerCase()
    const matchesSearch =
      lead.name.toLowerCase().includes(q) ||
      lead.email.toLowerCase().includes(q) ||
      (lead.company || "").toLowerCase().includes(q) ||
      (lead.phone || "").toLowerCase().includes(q)
    const matchesStatus = filterStatus === "all" || lead.status === filterStatus
    return matchesSearch && matchesStatus
  })

  const stats = {
    total: leads.length,
    newCount: leads.filter((l) => l.status === "new").length,
    contacted: leads.filter((l) => l.status === "contacted").length,
    converted: leads.filter((l) => l.status === "converted").length,
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            Leads
          </h2>
          <p className="text-muted-foreground mt-1">
            จัดการ Lead ที่เข้ามาจากเว็บไซต์และช่องทางต่าง ๆ
          </p>
        </div>
        <button
          type="button"
          onClick={fetchLeads}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          รีเฟรช
        </button>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-2 flex flex-row items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Lead ทั้งหมด</p>
              <p className="text-2xl font-bold mt-1">{stats.total}</p>
            </div>
            <div className="h-10 w-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-600 dark:text-gray-300">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-2 flex flex-row items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">ใหม่</p>
              <p className="text-2xl font-bold mt-1 text-blue-600 dark:text-blue-400">
                {stats.newCount}
              </p>
            </div>
            <div className="h-10 w-10 rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <UserPlus className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-2 flex flex-row items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">ติดต่อแล้ว</p>
              <p className="text-2xl font-bold mt-1 text-yellow-600 dark:text-yellow-400">
                {stats.contacted}
              </p>
            </div>
            <div className="h-10 w-10 rounded-full bg-yellow-50 dark:bg-yellow-900/30 flex items-center justify-center text-yellow-600 dark:text-yellow-400">
              <UserCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-2 flex flex-row items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">เป็นลูกค้าแล้ว</p>
              <p className="text-2xl font-bold mt-1 text-purple-600 dark:text-purple-400">
                {stats.converted}
              </p>
            </div>
            <div className="h-10 w-10 rounded-full bg-purple-50 dark:bg-purple-900/30 flex items-center justify-center text-purple-600 dark:text-purple-400">
              <Star className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search & Filter */}
      <Card>
        <CardContent className="pt-2 space-y-4">
          <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาด้วยชื่อ, อีเมล, บริษัท, เบอร์โทร..."
                className="w-full pl-9 pr-4 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { key: "all", label: "ทั้งหมด" },
                { key: "new", label: "ใหม่" },
                { key: "contacted", label: "ติดต่อแล้ว" },
                { key: "qualified", label: "มีศักยภาพ" },
                { key: "converted", label: "เป็นลูกค้าแล้ว" },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilterStatus(item.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                    filterStatus === item.key
                      ? "bg-blue-600 text-white"
                      : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Table */}
          {loading ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              กำลังโหลดข้อมูล...
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              ไม่พบข้อมูล Lead
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 text-left text-xs text-muted-foreground">
                    <th className="pb-3 pr-4 font-medium">ชื่อ / อีเมล</th>
                    <th className="pb-3 pr-4 font-medium">บริษัท / เบอร์โทร</th>
                    <th className="pb-3 pr-4 font-medium">บริการที่สนใจ</th>
                    <th className="pb-3 pr-4 font-medium">สถานะ</th>
                    <th className="pb-3 pr-4 font-medium">วันที่เข้ามา</th>
                    <th className="pb-3 text-right font-medium">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {filteredLeads.map((lead) => {
                    const cfg = statusConfig[lead.status] || statusConfig.new
                    return (
                      <tr
                        key={lead.id}
                        className="hover:bg-gray-50/70 dark:hover:bg-gray-800/40 transition"
                      >
                        <td className="py-3 pr-4">
                          <div className="font-medium text-gray-900 dark:text-gray-100">
                            {lead.name}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {lead.email}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="text-gray-700 dark:text-gray-300">
                            {lead.company || "-"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {lead.phone || "-"}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-gray-700 dark:text-gray-300">
                          {lead.interest
                            ? interestLabels[lead.interest] || lead.interest
                            : "-"}
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            value={lead.status}
                            disabled={updatingId === lead.id}
                            onChange={(e) =>
                              updateStatus(lead.id, e.target.value)
                            }
                            className={`text-xs font-medium px-2.5 py-1.5 rounded-lg border border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer ${cfg.bg} ${cfg.color}`}
                          >
                            <option value="new" className="bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">ใหม่</option>
                            <option value="contacted" className="bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">ติดต่อแล้ว</option>
                            <option value="qualified" className="bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">มีศักยภาพ</option>
                            <option value="converted" className="bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">เป็นลูกค้าแล้ว</option>
                          </select>
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(lead.createdAt).toLocaleString("th-TH")}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedLead(lead)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            ดู
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Detail Modal */}
      {selectedLead && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setSelectedLead(null)}
        >
          <div
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                  {selectedLead.name}
                </h3>
                <p className="text-xs text-muted-foreground">
                  แหล่งที่มา: {selectedLead.source}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>{selectedLead.email}</span>
              </div>
              <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>{selectedLead.phone || "-"}</span>
              </div>
              <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>{selectedLead.company || "-"}</span>
              </div>
              <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                <Sparkles className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>
                  {selectedLead.interest
                    ? interestLabels[selectedLead.interest] ||
                      selectedLead.interest
                    : "-"}
                </span>
              </div>
              <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
                <span>
                  {new Date(selectedLead.createdAt).toLocaleString("th-TH")}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between gap-3">
              <select
                value={selectedLead.status}
                disabled={updatingId === selectedLead.id}
                onChange={(e) => updateStatus(selectedLead.id, e.target.value)}
                className="px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
              >
                <option value="new" className="bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">ใหม่</option>
                <option value="contacted" className="bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">ติดต่อแล้ว</option>
                <option value="qualified" className="bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">มีศักยภาพ</option>
                <option value="converted" className="bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">เป็นลูกค้าแล้ว</option>
              </select>

              <a
                href={`mailto:${selectedLead.email}`}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition"
              >
                <Mail className="h-4 w-4" />
                ส่งอีเมล
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
