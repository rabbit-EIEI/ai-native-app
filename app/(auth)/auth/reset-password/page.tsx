import { Suspense } from "react"
import type { Metadata } from "next"
import { Loader2 } from "lucide-react"
import ResetPasswordForm from "./ResetPasswordForm"

export const metadata: Metadata = {
    title: "ตั้งรหัสผ่านใหม่",
    description:
        "ตั้งรหัสผ่านใหม่ AI Native App — กรอกรหัสผ่านใหม่เพื่อเข้าสู่ระบบอีกครั้ง",
}

export default function ResetPasswordPage() {
    return (
        <Suspense
            fallback={
                <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-8 w-8 animate-spin text-purple-500" />
                </div>
            }
        >
            <ResetPasswordForm />
        </Suspense>
    )
}
