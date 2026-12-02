import Link from "next/link"
import Image from "next/image"

export default function Footer() {
    return (
        <footer className="border-t bg-muted/30 py-12">
            <div className="mx-auto max-w-7xl px-6">
                <div className="grid gap-8 md:grid-cols-3">
                    {/* Brand */}
                    <div>
                        <div className="mb-3 flex items-center gap-3">
                            <Image
                                src="/logo.png"
                                alt="ยางถูก.com Logo"
                                width={60}
                                height={48}
                                className="h-12 w-auto object-contain"
                            />
                            <span className="text-lg font-bold">ยางถูกดอดคอม</span>
                        </div>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                            ศูนย์รวมยางรถยนต์และล้อแม็กซ์และยางคุณภาพดีราคาถูก
                        </p>
                    </div>

                    {/* Links */}
                    <div>
                        <h3 className="mb-3 font-semibold">ลิงก์ด่วน</h3>
                        <ul className="space-y-2 text-sm text-muted-foreground">
                            <li>
                                <Link href="/#features" className="hover:text-foreground transition-colors">
                                    ฟีเจอร์
                                </Link>
                            </li>
                            <li>
                                <Link href="/#about" className="hover:text-foreground transition-colors">
                                    เกี่ยวกับเรา
                                </Link>
                            </li>
                            <li>
                                <Link href="/#team" className="hover:text-foreground transition-colors">
                                    ทีมงาน
                                </Link>
                            </li>
                            <li>
                                <Link href="/auth/signin" className="hover:text-foreground transition-colors">
                                    เข้าสู่ระบบ
                                </Link>
                            </li>
                        </ul>
                    </div>

                    {/* Contact */}
                    <div>
                        <h3 className="mb-3 font-semibold">ติดต่อ</h3>
                        <ul className="space-y-2 text-sm text-muted-foreground">
                            <li>IT Genius Engineering</li>
                            <li>อ.ต่าย วชิระ สารพัฒนา</li>
                            <li>
                                <a
                                    href="https://www.xn--12cl9b5b9dyb.com/"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-yellow-600 hover:text-yellow-500 dark:text-yellow-400 dark:hover:text-yellow-300 transition-colors"
                                >
                                    www.ยางถูก.com
                                </a>
                            </li>
                        </ul>
                    </div>
                </div>

                <div className="mt-10 border-t pt-6 text-center text-sm text-muted-foreground">
                    <p>© 2026 AI Native App — Next.js 16: The AI-Native Developer Masterclass</p>
                    <p className="mt-1">ยางถูกดอดคอม (โดย Mr.Vachira Sarapattana)</p>
                </div>
            </div>
        </footer>
    )
}