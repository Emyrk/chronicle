import { describe, expect, it, vi } from "vitest"
import { lauxlib } from "fengari"
import { createGuideRuntimePool } from "./runtime"
import { createReportRuntime } from "./reportRuntime"

describe("scoped runtime pool", () => {
  it("allocates one VM, isolates globals, libraries and require caches, and stops independently", () => {
    const allocate = vi.spyOn(lauxlib, "luaL_newstate")
    const pool = createGuideRuntimePool()
    const options = (source: string) => ({ entrypoint: "main.lua", sources: { "main.lua": source, "helper.lua": "return {}" } })
    const first = pool.create(options(`leaked = true; math.leaked = true; string.leaked = true; getmetatable("").leaked = true; require("helper").leaked = true`))
    const second = pool.create(options(`assert(not leaked and not math.leaked and not string.leaked); assert(not getmetatable("").leaked); assert(not require("helper").leaked)`))
    try {
      first.start()
      second.start()
      first.stop()
      expect(() => second.start()).not.toThrow()
      expect(allocate).toHaveBeenCalledTimes(1)
    } finally { pool.stop(); allocate.mockRestore() }
    expect(() => second.start()).toThrow(/stopped/)
  })
})

const definition = (overrides = "") => `
Report:Register({
  initShared=function(p) return {total=0, label=p.label} end,
  initInstance=function(source,shared)
    assert(Report.GetPhase()=="instance")
    assert(not previous); previous=source.id
    Panel:OnEvent(function(event) Report.GetState().count=Report.GetState().count+1 end)
    return {count=0, id=source.id}
  end,
  completeInstance=function(state,shared) shared.total=shared.total+state.count; return {id=state.id,count=state.count} end,
  reduce=function(shared,payloads) return {total=shared.total, logs=#payloads, empty={}, array=Report.Array({}), null=Report.Null} end,
  view=function(result) local f=CreateFrame("Frame"); f:CreateFontString():SetText(tostring(result.total)); result.total=999 end,
  ${overrides}
})`
const report = (source = definition()) => createReportRuntime({ entrypoint: "main.lua", sources: { "main.lua": source }, panelStreams: ["damage"] })

describe("report instruction budgets", () => {
  it("completes, reduces and views raid-sized payloads without using the event-callback quota", () => {
    const runtime = report(`Report:Register({
      initShared=function() return {} end,
      initInstance=function() return {} end,
      completeInstance=function()
        local rows=Report.Array({})
        for i=1,500 do rows[i]={guid="player-"..i,name="Player "..i,attempts=1000,grants=20,rate=0.02,low=0.01,high=0.03} end
        return {players=rows}
      end,
      reduce=function(shared,payloads) return {logs=payloads} end,
      view=function(result)
        local total=0
        for i=1,100000 do total=total+1 end
        CreateFrame("FontString","count",UIParent):SetText(tostring(#result.logs))
      end,
    })`)
    try {
      runtime.initialize()
      const payloads=[]
      for (const id of ["one","two","three"]) {
        runtime.beginInstance({id})
        payloads.push(runtime.completeInstance())
      }
      const result=runtime.reduce(payloads)
      expect(result).toMatchObject({logs: [{players: expect.any(Array)}, {players: expect.any(Array)}, {players: expect.any(Array)}]})
      expect(() => runtime.view(result)).not.toThrow()
    } finally { runtime.stop() }
  })

  it("still terminates unbounded report lifecycle code", () => {
    const runtime=report(definition("reduce=function() while true do end end,"))
    try {
      runtime.initialize()
      expect(() => runtime.reduce([])).toThrow("instruction budget exceeded")
    } finally { runtime.stop() }
  })

  it("keeps the lower instruction quota for each report event callback", () => {
    const runtime=report(`Report:Register({
      initShared=function() return {} end,
      initInstance=function()
        Panel:OnEvent(function() local n=0; for i=1,100000 do n=n+1 end end)
        return {}
      end,
      completeInstance=function(state) return state end,
      reduce=function() return {} end,
      view=function() end,
    })`)
    try {
      runtime.initialize(); runtime.beginInstance({id:"one"})
      expect(() => runtime.panelStreamEvent("damage",{index:0,offsetMilli:0},"e",true)).toThrow("instruction budget exceeded")
    } finally { runtime.stop() }
  })
})

describe("report lifecycle", () => {
  it("carries shared state across logs and append, isolates reports, renders a copied result", () => {
    const runtime=report(), other=report()
    try {
      expect(runtime.initialize({label:"test"})).toEqual({total:0,label:"test"})
      other.initialize({})
      const payloads=[]
      for (const id of ["a","b"]) {
        runtime.beginInstance({id})
        runtime.panelStreamEvent("damage",{index:0,offsetMilli:0},"enc",true)
        runtime.panelComplete()
        payloads.push(runtime.completeInstance())
      }
      const result=runtime.reduce(payloads)
      expect(result).toEqual({total:2,logs:2,empty:{},array:[],null:null})
      expect(runtime.view(result).length).toBeGreaterThan(0)
      expect(result).toHaveProperty("total",2)
      // Reduction and rendering are disposable scopes; append still uses the accumulated shared state.
      runtime.beginInstance({id:"c"})
      runtime.panelStreamEvent("damage",{index:0,offsetMilli:0},"enc",true)
      payloads.push(runtime.completeInstance())
      expect(runtime.reduce(payloads)).toHaveProperty("total",3)
      expect(other.reduce([])).toHaveProperty("total",0)
    } finally { runtime.stop(); other.stop() }
  })
  it("round-trips Unicode, escaped strings, object keys and fractional numbers", () => {
    const runtime = report(`Report:Register({
      initShared=function(p) return p end,
      initInstance=function(source,shared) return shared end,
      completeInstance=function(state) return state end,
      reduce=function(shared,payloads) return {shared=shared, computed=1/3} end,
      view=function() end,
    })`)
    const input = { 'quoted"key': 'Tést 雪\\path\n\t"quoted"', fraction: 1 / 3 }
    try {
      expect(runtime.initialize(input)).toEqual(input)
      runtime.beginInstance({ id: "one" })
      expect(runtime.completeInstance()).toEqual(input)
      expect(runtime.reduce([])).toEqual({ shared: input, computed: 1 / 3 })
    } finally { runtime.stop() }
  })
  it("supports append after reduction and repeated reduction", () => {
    const runtime=report()
    try {
      runtime.initialize({})
      for (const id of ["a","b","c"]) {
        runtime.beginInstance({id})
        runtime.panelStreamEvent("damage",{index:0,offsetMilli:0},"enc",true)
        runtime.completeInstance()
        expect(runtime.reduce([])).toHaveProperty("total",id==="a"?1:id==="b"?2:3)
      }
      expect(runtime.reduce([])).toHaveProperty("total",3)
    } finally { runtime.stop() }
  })
  it.each([
    ['local t={}; t.self=t; return t',/cyclic/],
    ['return {bad=function() end}',/unsupported report function/],
    ['return {bad=0/0}',/nonfinite/],
    ['return {[1]=1,bad=2}',/mixed/],
    ['return {[2]=1}',/sparse/],
  ])("rejects non-JSON payload %s", (body, expected) => {
    const runtime=report(definition(`completeInstance=function() ${body} end,`))
    try { runtime.initialize({}); runtime.beginInstance({}); expect(()=>runtime.completeInstance()).toThrow(expected) } finally { runtime.stop() }
  })
  it("delivers optional encounter hooks and refreshes unit lookup per source", () => {
    const runtime=report(definition(`
      initInstance=function(source) return {name=Chronicle.GetUnit("guid").name, starts=0, ends=0} end,
      onEncounterStart=function(state,shared,meta) state.starts=state.starts+1; state.encounter=meta.id end,
      onEncounterEnd=function(state) state.ends=state.ends+1 end,
      completeInstance=function(state) return state end,
    `))
    try {
      runtime.initialize({})
      for (const name of ["First","Second"]) {
        runtime.beginInstance({id:name},{guid:{guid:"guid",name,player:true}})
        runtime.encounterStart({id:"enc"}); runtime.encounterEnd({id:"enc"})
        expect(runtime.completeInstance()).toEqual({name,starts:1,ends:1,encounter:"enc"})
      }
    } finally { runtime.stop() }
  })
  it("rejects late asynchronous requests in completion and reduction", () => {
    for (const hook of ["completeInstance", "reduce"]) {
      const runtime=report(definition(`${hook}=function() Chronicle.GetSpell(123,function() end); return {} end,`))
      try {
        runtime.initialize({})
        if(hook==="completeInstance") runtime.beginInstance({})
        expect(()=>hook==="completeInstance" ? runtime.completeInstance() : runtime.reduce([])).toThrow(/GetSpell is unavailable/)
        expect(runtime.takeSpellRequests()).toEqual([])
      } finally { runtime.stop() }
    }
  })
  it("rejects invalid host data before entering Lua", () => {
    const runtime=report()
    const cycle: Record<string, unknown>={}; cycle.self=cycle
    try { expect(()=>runtime.initialize(cycle as never)).toThrow(/cyclic/) } finally { runtime.stop() }
  })
  it("rejects reducer mutation without corrupting retained shared state", () => {
    const runtime=report(definition('reduce=function(shared,payloads) shared.total=99; return shared end,'))
    try { runtime.initialize({}); expect(()=>runtime.reduce([])).toThrow(/read-only/); expect(()=>runtime.reduce([])).toThrow(/read-only/) } finally { runtime.stop() }
  })
  it("requires asynchronous spell callbacks to drain before completion", () => {
    const runtime=report(definition('initInstance=function() Chronicle.GetSpell(123,function(spell) Report.GetState().name=spell.name end); return {} end, completeInstance=function(s) return s end,'))
    try {
      runtime.initialize({}); runtime.beginInstance({})
      expect(runtime.takeSpellRequests()).toEqual([123])
      expect(()=>runtime.completeInstance()).toThrow(/pending GetSpell/)
      runtime.deliverSpells([{id:123,spell:{id:123,name:"Spell"}}])
      expect(runtime.completeInstance()).toEqual({name:"Spell"})
      runtime.beginInstance({})
      expect(runtime.takeSpellRequests()).toEqual([123])
    } finally { runtime.stop() }
  })
  it("rejects UI in processing and registration, including fresh viewer registration", () => {
    const runtime=report(definition('initInstance=function() CreateFrame("Frame") end,'))
    const startup=report('CreateFrame("Frame")\n'+definition())
    const viewer=report('if CreateFrame then CreateFrame("Frame") end\n'+definition())
    try {
      runtime.initialize({}); expect(()=>runtime.beginInstance({})).toThrow()
      expect(()=>startup.initialize({})).toThrow()
      expect(()=>viewer.view({total:1})).toThrow(/view phase/)
    } finally { runtime.stop(); startup.stop(); viewer.stop() }
  })
})
