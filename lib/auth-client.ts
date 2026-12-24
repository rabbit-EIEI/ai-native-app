import { createAuthClient } from "better-auth/react"
import { adminClient, twoFactorClient } from "better-auth/client/plugins"
import { ac, admin, manager, user } from "./permissions"

export const authClient = createAuthClient({
    baseURL:
        typeof window !== "undefined"
            ? window.location.origin
            : process.env.NEXT_PUBLIC_BETTER_AUTH_URL || "http://localhost:3000",
    plugins: [
        adminClient({
            ac,
            roles: {
                admin,
                manager,
                user,
            },
        }),
        twoFactorClient({
            onTwoFactorRedirect() {
                window.location.href = "/auth/verify-2fa"
            },
        }),
    ],
})

export const {
    signIn,
    signUp,
    signOut,
    useSession,
} = authClient
