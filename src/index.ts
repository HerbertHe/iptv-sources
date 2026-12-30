import { hrtime } from "process"

import { updateChannelsJson } from "./channels"
import {
    cleanFiles,
    getContent,
    mergeSources,
    mergeTxts,
    writeEpgXML,
    writeM3u,
    writeM3uToTxt,
    writeSources,
} from "./file"
import { validSourceContent } from "./fetch"
import { updateChannelList, updateReadme } from "./readme"
import { sources, handle_m3u, type ISource } from "./sources"
import { updateByRollback, updateEPGByRollback } from "./rollback"
import { epgs_sources } from "./epgs"
import type { TEPGSource } from "./epgs/utils"
import { writeTvBoxJson } from "./tvbox"
import { Collector, collectM3uSource } from "./utils"
import { runCustomTask } from "./task/custom"

type SourceResult = ["normal" | "rollback" | "failed", number | undefined]
type EpgResult = ["normal" | "rollback" | "failed"]
type SourceUpdate = { result: SourceResult; m3u?: string; collected?: Map<string, string[]> }
type EpgUpdate = { result: EpgResult; xml?: string }

const updateSource = async (sr: ISource): Promise<SourceUpdate> => {
    console.log(`[TASK] Fetch ${sr.name}`)
    const [ok, text, now] = await getContent(sr)
    const skip = ["o_all", "all"].includes(sr.f_name)
    const makeCollector = () => Collector(undefined, (v) => !/^([a-z]+):\/\//i.test(v))
    let collector = makeCollector()
    let result: [string, number] | undefined
    let status: SourceResult[0] = "normal"
    if (ok && text) {
        try {
            const parsed = sr.filter(text, skip ? "skip" : "normal", collector.collect)
            if (parsed[1] > 0 && validSourceContent(sr, parsed[0])) {
                result = parsed
                console.log(`Fetch m3u from ${sr.name} finished, cost ${Number(hrtime.bigint() - now) / 1e6} ms`)
            } else {
                console.warn(`[WARNING] ${sr.name}: filter produced an empty/invalid list`)
            }
        } catch (err) {
            console.warn(`[WARNING] ${sr.name}: cannot parse source (${String(err)})`)
        }
    }
    if (!result) {
        status = "rollback"
        result = await updateByRollback(sr, sr.filter)
        // Rollback lists are already filtered; reconstruct their collector so
        // merged source output remains usable even when every source rolls back.
        collector = makeCollector()
        if (result && !skip) {
            const lines = handle_m3u(result[0])
            for (let i = 1; i < lines.length; i += 2) {
                collectM3uSource(lines[i], lines[i + 1], collector.collect)
            }
        }
    }
    if (!result) {
        console.warn(`[WARNING] m3u ${sr.name} could not be updated or restored`)
        return { result: ["failed", undefined] }
    }

    const [m3u, count] = result
    return { result: [status, count], m3u, collected: collector.result() }
}

const updateEpg = async (sr: TEPGSource): Promise<EpgUpdate> => {
    console.log(`[TASK] Fetch EPG ${sr.name}`)
    const [ok, text, now] = await getContent(sr)
    if (ok && text) {
        console.log(`Fetch EPG from ${sr.name} finished, cost ${Number(hrtime.bigint() - now) / 1e6} ms`)
        return { result: ["normal"], xml: text }
    }
    const backup = await updateEPGByRollback(sr)
    if (backup) {
        return { result: ["rollback"], xml: backup }
    }
    console.warn(`[WARNING] EPG ${sr.name} could not be updated or restored`)
    return { result: ["failed"] }
}

const main = async () => {
    const updates = await Promise.all(sources.map(updateSource))
    const sources_res = updates.map(update => update.result)
    // Keep the previous local output and refuse a new deployment if every
    // upstream and rollback source failed.
    if (!sources_res.some(r => r[0] !== "failed")) throw new Error("All playlist sources failed")

    const epgUpdates = await Promise.all(epgs_sources.map(updateEpg))
    const epgs_res = epgUpdates.map(update => update.result)

    cleanFiles()
    updates.forEach((update, i) => {
        if (!update.m3u || !update.collected) return
        const sr = sources[i]
        const { m3u, collected, result } = update
        writeM3u(sr.f_name, m3u)
        writeM3uToTxt(sr.name, sr.f_name, m3u)
        writeSources(sr.name, sr.f_name, collected)
        writeTvBoxJson(sr.f_name, [{ name: sr.name, f_name: sr.f_name }], sr.name)
        updateChannelList(sr.name, sr.f_name, m3u, result[0] === "rollback")
    })
    epgUpdates.forEach((update, i) => {
        if (update.xml) writeEpgXML(epgs_sources[i].f_name, update.xml)
    })

    console.log(`[TASK] Write important files`)
    mergeTxts()
    mergeSources()
    writeTvBoxJson("tvbox", sources.filter((_, i) => sources_res[i][0] !== "failed"), "Channels")
    updateChannelsJson(sources, sources_res, epgs_sources, epgs_res)
    updateReadme(sources, sources_res, epgs_sources, epgs_res)

    console.log(`[TASK] Make custom sources`)
    runCustomTask()
}

main().catch(err => {
    console.error(err)
    process.exitCode = 1
})
