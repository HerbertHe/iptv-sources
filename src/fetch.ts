import { handle_m3u, type ISource } from "./sources/utils"
import type { TEPGSource } from "./epgs/utils"
import { get_github_raw_proxy_url } from "./utils"

type Source = ISource | TEPGSource

export const sourceUrls = (url: string): string[] => {
    if (!url.startsWith("https://raw.githubusercontent.com/")) return [url]
    if (process.env.CLOSE_SOURCE_PROXY?.trim() === "true") return [url]

    const proxy = `${get_github_raw_proxy_url().replace(/\/+$/, "")}/${url}`
    // Raw GitHub is accessible to GitHub Actions without a third-party proxy.
    // Respect an explicitly configured proxy while retaining the direct fallback.
    return process.env.CUSTOM_GITHUB_RAW_SOURCE_PROXY_URL?.trim()
        ? [proxy, url]
        : [url, proxy]
}

export const validSourceContent = (src: Source, text: string): boolean => {
    if ("filter" in src) {
        const lines = handle_m3u(text)
        return lines.length >= 3 && /^#EXTM3U(?:\s|$)/.test(lines[0]) && lines.length % 2 === 1
    }
    // Reject HTML error pages/non-XML responses, even when HTTP status is 200.
    return /^(?:\s|\uFEFF)*(?:<\?xml[^>]*\?>\s*)?(?:<!DOCTYPE\s+tv[^>]*>\s*)?<tv(?:\s|>)/i.test(text)
        && /<\/(?:tv)>\s*$/i.test(text)
        && /<(?:channel|programme)(?:\s|>)/i.test(text)
}

export const fetchSource = async (src: Source, urls: string[]): Promise<string | undefined> => {
    for (const url of [...new Set(urls)]) {
        try {
            const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
            if (!res.ok) {
                console.warn(`[WARNING] ${src.name}: HTTP ${res.status} from ${new URL(url).hostname}`)
                continue
            }
            const text = await res.text()
            if (!validSourceContent(src, text)) {
                console.warn(`[WARNING] ${src.name}: empty/invalid response from ${new URL(url).hostname}`)
                continue
            }
            return text
        } catch (err) {
            console.warn(`[WARNING] ${src.name}: request failed (${err instanceof Error ? err.message : String(err)})`)
        }
    }
    return undefined
}
