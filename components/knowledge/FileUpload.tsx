"use client"

import { useState, useRef } from "react"

interface FileUploadProps {
  onUploadSuccess: () => void
  visibility?: "public" | "internal"
}

export default function FileUpload({
  onUploadSuccess,
  visibility = "public",
}: FileUploadProps) {
  const [isUploading, setIsUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [uploadStatus, setUploadStatus] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const ACCEPTED_TYPES = ".pdf,.csv,.txt,.md,.docx,.doc,.xlsx"
  const MAX_SIZE_MB = 10

  async function handleFiles(files: FileList) {
    if (files.length === 0) return

    setIsUploading(true)
    setUploadStatus(null)

    let successCount = 0

    for (const file of Array.from(files)) {
      // ตรวจสอบขนาด
      if (file.size > MAX_SIZE_MB * 1024 * 1024) {
        setUploadStatus(`❌ ${file.name} เกินขนาด ${MAX_SIZE_MB}MB`)
        continue
      }

      try {
        const formData = new FormData()
        formData.append("file", file)
        formData.append("visibility", visibility)

        const res = await fetch("/api/knowledge/upload", {
          method: "POST",
          body: formData,
        })

        const data = (await res.json()) as { error?: string }

        if (res.ok) {
          successCount++
        } else {
          setUploadStatus(`❌ ${file.name}: ${data.error || "อัปโหลดไม่สำเร็จ"}`)
        }
      } catch {
        setUploadStatus(`❌ ${file.name}: เกิดข้อผิดพลาดในการอัปโหลด`)
      }
    }

    if (successCount > 0) {
      setUploadStatus(`✅ อัปโหลดสำเร็จ ${successCount} ไฟล์`)
      onUploadSuccess()
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }

    setIsUploading(false)
  }

  return (
    <div
      className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
        dragOver
          ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30"
          : "border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50"
      }`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        handleFiles(e.dataTransfer.files)
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_TYPES}
        multiple
        onChange={(e) => e.target.files && handleFiles(e.target.files)}
        className="hidden"
      />

      <div className="text-4xl mb-3">📁</div>
      <p className="text-gray-700 dark:text-gray-200 font-medium mb-1">
        {isUploading ? "⏳ กำลังอัปโหลด..." : "ลากไฟล์มาวางที่นี่"}
      </p>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
        รองรับ PDF, CSV, TXT, MD, DOCX, DOC, XLSX (สูงสุด {MAX_SIZE_MB}MB)
      </p>
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={isUploading}
        className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition disabled:opacity-50 cursor-pointer"
      >
        เลือกไฟล์
      </button>

      {uploadStatus && (
        <p className="mt-3 text-sm text-gray-700 dark:text-gray-200">{uploadStatus}</p>
      )}
    </div>
  )
}
