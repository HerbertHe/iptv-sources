import { test } from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, copyFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const raw = "https://raw.githubusercontent.com/"
const proxy = "https://ghfast.top/"
const cctv = `${raw}iptv-org/iptv/master/streams/cn_cctv.m3u`
const cgtn = `${raw}iptv-org/iptv/master/streams/cn_cgtn.m3u`
const fmml = `${raw}fanmingming/live/main/tv/m3u/ipv6.m3u`

function run(t, overrides = {}) {
    const dir = mkdtempSync(join(tmpdir(), "iptv-update-test-"))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    for (const f of ["README.temp.md", "LIST.temp.md"]) copyFileSync(join(root, f), join(dir, f))
    mkdirSync(join(dir, "m3u", "txt"), { recursive: true })
    writeFileSync(join(dir, "m3u", "j_home.m3u"), "obsolete")
    writeFileSync(join(dir, "m3u", "txt", "j_iptv.txt"), "obsolete")
    const p = spawnSync(process.execPath, ["--import", join(root, "tests/mock-fetch.mjs"), join(root, "dist/index.js")], {
        cwd: dir,
        env: {...process.env, CLOSE_SOURCE_PROXY: "", CUSTOM_GITHUB_RAW_SOURCE_PROXY_URL: "", ROLLBACK_URLS: "", CUSTOM_URL: "https://test.example", TEST_SCENARIO: "normal", ...overrides},
        encoding: "utf8", timeout: 20000,
    })
    const read = file => readFileSync(join(dir, file), "utf8")
    return {p, dir, read, calls: JSON.parse(read("requests.json"))}
}

test("direct/proxy/rollback/failure generate truthful indexes and FreeTV outputs", t => {
    const {p, dir, read, calls} = run(t)
    assert.equal(p.status, 0, p.stdout + p.stderr)
    assert.ok(calls.includes(fmml)); assert.ok(!calls.includes(proxy + fmml))
    assert.ok(calls.indexOf(cctv) < calls.indexOf(proxy + cctv)); assert.ok(calls.includes(proxy + cctv))
    assert.ok(calls.includes(proxy + cgtn)) // upstream HTTP 200 was an empty list
    assert.ok(calls.includes("https://m3u.ibert.me/cymz6_lives.m3u")); assert.ok(calls.includes("https://iptv.b2og.com/cymz6_lives.m3u"))
    assert.ok(calls.includes("https://freetv.us.ci/live.m3u"))
    assert.ok(!calls.some(url => /joevess|j_home\.m3u|j_iptv\.m3u/.test(url)))
    const readme = read("m3u/README.md")
    const row = label => readme.split("\n").find(l => l.startsWith(`| ${label} |`))
    assert.match(row("FreeTV 视界通"), /\| 2 \| - \|$/)
    assert.match(row("iptv.org stream China CCTV"), /\| 2 \| - \|$/)
    assert.match(row("cymz6/AutoIPTV-Hotel lives"), /\| 2 \| ✅ \|$/)
    assert.match(row("qwerttvv/Beijing-IPTV IPTV Mobile Multicast"), /update failed \| update failed \|$/)
    assert.match(row("51zmt.top cc"), /\| ✅ \|$/)
    assert.match(row("51zmt.top difang"), /\| update failed \|$/)
    assert.doesNotMatch(readme, /joevess/)
    const catalog = JSON.parse(read("m3u/channels.json"))
    assert.equal(catalog.channels.find(c => c.name === "FreeTV 视界通").count, 2)
    assert.ok(!catalog.channels.some(c => c.m3u.includes("q_bj_iptv_mobile_m")))
    assert.ok(!catalog.epgs.some(e => e.epg.includes("51zmt_df")))
    assert.match(read("m3u/freetv.m3u"), /^#EXTM3U/)
    assert.match(read("m3u/txt/freetv.txt"), /Test1,https:\/\/example.invalid/)
    assert.match(read("m3u/list/freetv.list.md"), /Test2/)
    assert.match(read("m3u/tvbox/freetv.json"), /freetv.txt/)
    assert.match(read("m3u/tvbox/tvbox.json"), /freetv.txt/)
    assert.doesNotMatch(read("m3u/tvbox/tvbox.json"), /\/txt\/(?:q_bj_iptv_mobile_m|j_home|j_iptv)\.txt/)
    assert.match(read("m3u/sources/cymz6_lives.json"), /example.invalid/)
    assert.ok(!existsSync(join(dir, "m3u/j_home.m3u")))
    assert.ok(!existsSync(join(dir, "m3u/txt/j_iptv.txt")))
})

test("CLOSE_SOURCE_PROXY disables all proxy attempts", t => {
    const {p, calls, read} = run(t, {CLOSE_SOURCE_PROXY: "true"})
    assert.equal(p.status, 0, p.stdout + p.stderr)
    assert.ok(!calls.some(u => u.startsWith(proxy)))
    assert.match(read("m3u/README.md").split("\n").find(l => l.startsWith("| iptv.org stream China CCTV |")), /\| 2 \| ✅ \|$/)
})

test("explicit custom proxy is preferred and direct fallback still works", t => {
    const {p, calls} = run(t, {CUSTOM_GITHUB_RAW_SOURCE_PROXY_URL: "https://custom-proxy.example/"})
    assert.equal(p.status, 0, p.stdout + p.stderr)
    assert.ok(calls.indexOf("https://custom-proxy.example/" + fmml) >= 0)
    assert.ok(calls.indexOf("https://custom-proxy.example/" + fmml) < calls.indexOf(fmml))
})

test("all failed sources cause nonzero exit instead of publishing empty indexes", t => {
    const {p, dir} = run(t, {TEST_SCENARIO: "all-fail"})
    assert.notEqual(p.status, 0)
    assert.match(p.stderr, /All playlist sources failed/)
    assert.ok(!existsSync(join(dir, "m3u/README.md")))
    assert.equal(readFileSync(join(dir, "m3u/j_home.m3u"), "utf8"), "obsolete")
})
