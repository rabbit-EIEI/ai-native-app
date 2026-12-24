import { Metadata } from "next"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import LeadContent from "@/app/(main)/management/lead/LeadContent"

export const metadata: Metadata = {
  title: "Leads",
  description: "จัดการ Lead ที่เข้ามาจากเว็บไซต์และช่องทางต่าง ๆ",
  keywords: ["Leads", "ลีด", "AI Native App", "Lead Management"],
}

export default async function LeadPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session) {
    redirect("/dashboard")
  }

  const userRoles = (session.user.role ?? "user")
    .split(",")
    .map((r: string) => r.trim())
  if (!userRoles.includes("admin") && !userRoles.includes("manager")) {
    redirect("/dashboard")
  }

  return <LeadContent />
}
