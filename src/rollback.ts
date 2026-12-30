import { hrtime } from "process"

import type { ISource } from "./sources"
import { get_rollback_urls } from "./utils"
import type { TEPGSource } from "./epgs/utils"
import { fetchSource, validSourceContent } from "./fetch"

const rollbackUrls = (file: string, idx: number) =>
    get_rollback_urls().slice(idx).filter(Boolean).map(url => `${url.replace(/\/+$/, "")}/${file}`)

export const updateByRollback = async (
    sr: ISource,
    sr_filter: ISource["filter"],
    idx: number = 0
): Promise<[string, number] | undefined> => {
    for (const url of rollbackUrls(`${sr.f_name}.m3u`, idx)) {
        const now = hrtime.bigint()
        const text = await fetchSource(sr, [url])
        if (!text) continue
        try {
            const result = sr_filter(text, "rollback")
            if (result[1] > 0 && validSourceContent(sr, result[0])) {
                console.log(`Fetch m3u from ${sr.name} with ROLLBACK from ${url}, cost ${Number(hrtime.bigint() - now) / 1e6} ms`)
                return result
            }
            console.warn(`[WARNING] ${sr.name}: rollback produced an empty/invalid list`)
        } catch (err) {
            console.warn(`[WARNING] ${sr.name}: cannot parse rollback (${String(err)})`)
        }
    }
    return undefined
}

export const updateEPGByRollback = async (
    sr: TEPGSource,
    idx: number = 0
): Promise<string | undefined> =>
    fetchSource(sr, rollbackUrls(`epg/${sr.f_name}.xml`, idx))
