import { writeFileSync } from "node:fs"

const calls = []
const scenario = process.env.TEST_SCENARIO || "normal"
const raw = "https://raw.githubusercontent.com/"
const primary = "https://m3u.ibert.me/"
const m3u = '#EXTM3U\n#EXTINF:-1 tvg-name="Test1" group-title="Test",Test1\nhttps://example.invalid/test/one\n#EXTINF:-1 tvg-name="Test2" group-title="Test",Test2\nhttps://example.invalid/test/two\n'
const xml = '<?xml version="1.0"?><tv><channel id="Test1"><display-name>Test1</display-name></channel></tv>'
const html = "<html>Denied</html>"
const answer = (text, status = 200) => new Response(text, {status})
process.on("exit", () => writeFileSync("requests.json", JSON.stringify(calls)))

globalThis.fetch = async input => {
    const url = typeof input === "string" ? input : input.url
    calls.push(url)
    if (scenario === "all-fail") return answer(html, 503)
    if (url.startsWith("https://custom-proxy.example/")) return answer(html, 403)
    if (url.includes("IPTV-Mobile-Multicast") || url.endsWith("q_bj_iptv_mobile_m.m3u") || url.endsWith("difang.xml") || url.endsWith("51zmt_df.xml")) return answer(html, 404)
    if (url.includes("cymz6/AutoIPTV-Hotel")) return answer(html, 404)
    if (url.startsWith(primary) && (url.endsWith("cymz6_lives.m3u") || url.endsWith("51zmt_cc.xml"))) return answer(html)
    if (url.endsWith("/cc.xml")) return answer(html, 403)
    if (url.startsWith(raw) && url.endsWith("cn_cctv.m3u")) return answer(html, 403)
    if (url.startsWith(raw) && url.endsWith("cn_cgtn.m3u")) return answer("#EXTM3U\n")
    if (url.endsWith(".xml")) return answer(xml)
    if (url.endsWith(".m3u") || url.endsWith(".m3u8")) return answer(m3u)
    throw Error(`Unexpected mock request: ${url}`)
}
