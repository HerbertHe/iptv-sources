import { collectM3uSource } from "../utils"
import { handle_m3u, type ISource, type TSources } from "./utils"

export const freetv_filter: ISource["filter"] = (raw, caller, collectFn) => {
    const rawArray = handle_m3u(raw)

    if (caller === "normal" && collectFn) {
        for (let i = 1; i < rawArray.length; i += 2) {
            collectM3uSource(rawArray[i], rawArray[i + 1], collectFn)
        }
    }

    return [rawArray.join("\n"), (rawArray.length - 1) / 2]
}

export const freetv_sources: TSources = [
    {
        name: "FreeTV 视界通",
        f_name: "freetv",
        // The direct-live list advertised by the upstream TVBox interface.
        // P2P and video-site live rooms require separate playback support.
        url: "https://freetv.us.ci/live.m3u",
        filter: freetv_filter,
    },
]
