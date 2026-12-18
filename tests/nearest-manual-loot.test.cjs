const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scriptFiles = [...html.matchAll(/<script src="([^"]+)">/g)].map(([, file]) => file);

function boot(storage = new Map()) {
  const elements = new Map(), timers = new Map();
  let nextTimer = 0;
  function element() {
    let html = "";
    const classes = new Set(["hidden"]), events = new Map(), queries = new Map();
    return {
      width: 1060, height: 340, children: [], setAttribute() {},
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        toggle(c, yes) { if (yes) classes.add(c); else classes.delete(c); },
      },
      style: {},
      get innerHTML() { return html; },
      set innerHTML(value) { html = value; this.children = []; queries.clear(); },
      addEventListener: (name, fn) => events.set(name, fn), click: () => events.get("click")?.(),
      emit: (name, event) => events.get(name)?.(event),
      getBoundingClientRect: () => ({left:0,top:0,width:1060,height:340}), getContext: () => ({}), querySelectorAll: () => [],
      querySelector(selector) {
        if (!queries.has(selector)) queries.set(selector, element());
        return queries.get(selector);
      },
      appendChild(child) { this.children.push(child); },
    };
  }
  const ctx = vm.createContext({
    document: {
      createElement: element,
      querySelectorAll: () => [],
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
      },
    },
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    setTimeout(fn, delay) { timers.set(++nextTimer, { fn, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame() {}, window: { confirm: () => true },
  });
  const run = (code, filename) => vm.runInContext(code, ctx, { filename });
  run("Math.random = () => 0.9");
  for (const file of scriptFiles) run(fs.readFileSync(path.join(root, file), "utf8"), file);
  Object.assign(ctx,{ testSettle() {
    const entry=[...timers].find(([,t])=>t.delay===750);
    if(!entry)throw Error("Missing victory timer");
    timers.delete(entry[0]);entry[1].fn();
  }});
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome="saltflats") {
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function ingredient(id,prime=false){
      addIngredientToBag(id,prime);
      const p=state.bag.find(it=>it.baseId===id&&!it.isSpoiled&&!!it.isPrime===prime);
      if(!p)throw Error("missing actual ingredient "+id);
      return p.uid;
    }
    function build(stop,plan="moderate",form="team"){
      Math.random=()=>.9;
      camp(1,"saltflats");
      state.gold=20;
      feedMember("bardo",ingredient("salt_scallop"));feedMember("bardo",ingredient("salt_scallop"));
      camp(2,"saltflats");feedMember("bardo",ingredient("salt_scallop"));
      state.shopCandidates=["arin"];switchTab("shop");
      el.shopCards.children[0].querySelector(".shop-inherit-btn").click();el.inheritList.children[0].click();
      if(state.party[0].id!=="arin"||state.gold!==0)throw Error("actual 20G inheritance failed");
      const route=[
        "saltflats","magmariver","ambercanyon","bamboogale","sandsea","redwoodcanopy","biolagoon",
        "caldera","abyssreef","geysermarsh","monsoonarch","crimsonfalls","aurorasea","sapforest",
        "sporemire","obsidianpeak","prismcavern","sulfurbadlands","meteorcrater","saltflats"
      ];
      for(let f=3;f<=stop;f++){
        const zone=route[Math.floor((f-1)/10)%19];
        camp(f,zone);
        if(form==="team"&&f===11){
          state.gold=70;
          state.shopCandidates=["kain","serin"];
          switchTab("shop");
          el.shopCards.children[0].querySelector(".shop-buy-btn").click();
          el.shopCards.children[0].querySelector(".shop-buy-btn").click();
          if(state.party.length!==3||state.gold!==0)throw Error("expected normal paid hires");
        }
        if(form==="team"&&f>=11&&(plan!=="moderate"||f%3!==1)){
          const parts=BIOMES[zone].monsters.map(m=>INGREDIENTS[m.dropTable.common]);
          const high=parts.slice().sort((a,b)=>b.atk-a.atk)[0];
          const fast=parts.slice().sort((a,b)=>b.spdDelta-a.spdDelta)[0];
          feedMember("kain",ingredient(f%3===0?fast.id:high.id));
          feedMember("serin",ingredient(high.id));
        }
        if(plan==="moderate" && f%2===0) continue;
        const parts=BIOMES[zone].monsters.map(m=> INGREDIENTS[m.dropTable.common]);
        const p=parts.sort((a,b)=>(b.def+(b.cat==="rich"?4:0))-(a.def+(a.cat==="rich"?4:0)))[0];
        if(p.def>0)feedMember("arin",ingredient(p.id));
      }
      return {team:state.party,zone:state.biomeId,inheritanceSpent:20,hireSpent:form==="team"?70:0};
    }
    function mountTeam(json,floor,zone,mode="endless",life=1) {
      Math.random=()=>.9;
      state.mode=mode;state.party=JSON.parse(json);state.gold=60;
      state.groundDrops=[];
      for(const p of state.party)p.hp=Math.max(1,Math.round(p.maxHp*life));
      camp(floor,zone);
    }
    drawCanvas=()=>{};
    function lootSnapshot() {
      return {gold:state.gold, bag:state.bag.map(i=>[i.baseId,i.qty,i.isPrime,i.freshness]),
        ground:state.groundDrops.map(d=>[d.uid,d.ingId,d.isPrime,+d.x.toFixed(4),+d.y.toFixed(4),d.collected]),
        party:state.party.map(p=>[p.id,p.hp,p.maxHp]), floor:state.stage, phase:state.phase};
    }
    function eventAt(x,y){return {clientX:x,clientY:y};}
    function fillUntargetedPiles(exclude) {
      state.bag=[];state.selectedBagUid=null;
      Object.keys(INGREDIENTS).filter(id=>!exclude.includes(id)).slice(0,7).forEach(id=>addIngredientToBag(id));
      if(state.bag.length!==7)throw Error("expected seven real occupied slots");
    }
    function pickupWindow(json,floor,zone,seed,interact=true) {
      mountTeam(json,floor,zone,"classic",1);
      const excluded=BIOMES[zone].monsters.flatMap(e=>[e.dropTable.common,e.dropTable.rare]);
      for(const t of [AREA_BOSS_BASE, MILESTONE_BOSSES[floor]].filter(Boolean))excluded.push(t.dropTable.common,t.dropTable.rare);
      fillUntargetedPiles(excluded);
      setSeed(seed^0x19ea3213);state.enemies=spawnEnemiesForSubWave(floor,1,false);
      setSeed(seed);beginBattle();
      state.lastTime=0;
      let frame=0;while(state.phase==="battle"&&frame<5400){
        loop(++frame*1000/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies,...state.groundDrops].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid battlefield");
      }
      if(state.phase!=="transition")return {phase:state.phase,frame};
      const drops=state.groundDrops.filter(x=>!x.collected);
      const special=drops.find((d,i)=>d.isPrime&&drops.slice(0,i).some(o=>!o.isPrime&&Math.hypot(d.x-o.x,d.y-o.y)<38));
      const pre=lootSnapshot();
      let target=null;
      if(special){
        const other=drops.find(o=>o!==special&&!o.isPrime&&Math.hypot(special.x-o.x,special.y-o.y)<38);
        target={id:special.uid,part:special.ingId,neighborCommon:other.ingId,distance:Math.hypot(special.x-other.x,special.y-other.y)};
        if(interact)checkCanvasPickup(eventAt(special.x,special.y));
      }
      const click=lootSnapshot();
      Math.random=()=>.9; testSettle();
      return {phase:pre.phase,frame,target,pre,click,after:lootSnapshot()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module){
  test("clicking the nearer special drop stores it in the final space rather than selling the wrong item",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      camp(25,"sporemire");fillUntargetedPiles(["chitin_marrow","ferment_tongue"]);
      spawnGroundDrop("chitin_marrow",580,254,false);spawnGroundDrop("ferment_tongue",611,254,true);
      const gold=state.gold;canvas.emit("click",eventAt(611,234));
      const first=lootSnapshot();canvas.emit("mousemove",eventAt(580,234));const second=lootSnapshot();
      return {gold,first,second};
    })()`);
    assert.equal(r.first.gold,r.gold);
    assert.equal(r.first.bag.length,8);
    assert.deepEqual(r.first.bag.at(-1).slice(0,3),["ferment_tongue",1,true]);
    assert.deepEqual(r.first.ground.map(d=>d[5]),[false,true]);
    assert.ok(r.second.gold>r.gold);
    assert.deepEqual(r.second.ground.map(d=>d[5]),[true,true]);
  });

  test("hover prioritizes distance, not grade, and already-collected drops are excluded on the next event",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      camp(6,"sporemire");state.bag=[];
      spawnGroundDrop("ferment_tongue",607,254,true);spawnGroundDrop("chitin_marrow",585,254,false);
      canvas.emit("mousemove",eventAt(585,234));const first=lootSnapshot();canvas.emit("click",eventAt(585,234));
      return {first,second:lootSnapshot()};
    })()`);
    assert.deepEqual(r.first.ground.map(d=>d[5]),[false,true]);
    assert.deepEqual(r.first.bag.map(i=>i[0]),["chitin_marrow"]);
    assert.deepEqual(r.second.bag.map(i=>i[0]),["chitin_marrow","ferment_tongue"]);
  });

  test("exact-distance ties stay in spawn order, and the same 38px boundary applies after CSS scaling",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      camp(6,"sporemire");state.bag=[];
      spawnGroundDrop("chitin_marrow",580,254,false);spawnGroundDrop("ferment_tongue",600,254,true);
      canvas.getBoundingClientRect=()=>({left:20,top:40,width:530,height:170});
      canvas.emit("mousemove",eventAt(20+590/2,40+234/2));const tied=lootSnapshot();
      canvas.emit("mousemove",eventAt(20+638/2,40+234/2));const excluded=lootSnapshot();
      canvas.emit("mousemove",eventAt(20+637/2,40+234/2));const included=lootSnapshot();
      return {tied,excluded,included};
    })()`);
    assert.deepEqual(r.tied.ground.map(d=>d[5]),[true,false]);
    assert.deepEqual(r.excluded.ground.map(d=>d[5]),[true,false]);
    assert.deepEqual(r.included.ground.map(d=>d[5]),[true,true]);
  });
  test("real F25 spore combat drops can produce an overlap; the selected special part survives settlement",()=>{
    const g=boot(), team=g.read('build(24,"focused","team")').team;
    const r=g.read(`pickupWindow(${JSON.stringify(JSON.stringify(team))},25,"sporemire",1013904226)`);
    assert.equal(r.phase,"transition");
    assert.equal(r.target.part,"chitin_marrow");
    assert.ok(r.target.distance > 30 && r.target.distance < 38);
    assert.equal(r.click.ground.find(d=>d[5])[0],r.target.id);
    assert.equal(r.click.ground.filter(d=>d[5]).length,1);
    assert.deepEqual(r.click.bag.at(-1).slice(0,3),["chitin_marrow",1,true]);
    assert.ok(r.after.bag.some(i=>i[0]===r.target.part&&i[2]===true));
  });

}
