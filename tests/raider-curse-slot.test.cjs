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
    function snapshot() {
      return {gold:state.gold,stage:state.stage,phase:state.phase,
        bag:state.bag.map(i=>[i.baseId||i.baseDishName,i.qty,i.freshness,!!i.isSpoiled,!!i.isPrime]),
        party:state.party.map(p=>[p.id,p.hp,p.maxHp]), cost:getNextRecruitCost(),result:el.eventOutcomeText.textContent??null};
    }
    function timedFight(seed) {
      setSeed(seed^0x2ab3e2c1);state.enemies=spawnEnemiesForSubWave(state.stage,1,false);
      setSeed(seed);beginBattle();
      let frames=0;while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("invalid geometry");
        state.hitSparks.length=0;state.floatTexts.length=0;state.projectiles.length=0;state.slashEffects.length=0;
      }
      return {phase:state.phase,frames,drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,d.isPrime])};
    }
    function fillPantry() {
      state.bag=[];state.selectedBagUid=null;
      for(const id of ["onsen_yolk","onsen_yolk","cinder_nectar","aged_loin","sun_jerky",
                      "mineral_crop","oasis_nectar","storm_adductor","alpine_shank"])addIngredientToBag(id);
      if(state.bag.length!==8 || state.bag[0].qty!==2)throw Error("expected stocked pantry");
    }
    function prepareRaider(teamJson,seed,zone="abyssreef") {
      mountTeam(teamJson,12,zone,"classic",1);
      state.gold=0;fillPantry();
      Math.random=()=>.3;openSurvivalEvent(12);
      if(!el.eventTitle.textContent.includes("폭염"))throw Error("no actual heatwave");
      el.eventChoices.children[0].click();el.btnEventContinue.click();
      const heat=snapshot();
      if(timedFight(seed).phase!=="transition")return null;
      // Two stock draws: trigger an event, then pick raiders. This holds both arms to the same offered risk.
      let draws=0;Math.random=()=>draws++<2?0:.9;testSettle();
      if(state.stage!==13||state.phase!=="event"||!el.eventTitle.textContent.includes("습격"))throw Error("no actual raider");
      return {heat,before:snapshot()};
    }
    function settleEscape() {
      el.eventChoices.children[0].click();
      const after=snapshot();
      Math.random=()=>.9;el.btnEventContinue.click();
      return after;
    }
    function pickupAndSellNext(seed) {
      const encounter=timedFight(seed);
      if(encounter.phase!=="transition")return {encounter};
      Math.random=()=>.9;testSettle();
      const direct=snapshot();
      const native=new Set(BIOMES[state.biomeId].monsters.map(m=>m.dropTable.common));
      const loot=state.bag.filter(i=>native.has(i.baseId)&&!i.isSpoiled);
      const nativeUnits=loot.reduce((count, i)=>count+i.qty,0);
      for(const it of loot)for(let k=it.qty;k>0;k--)sellItem(it.uid);
      const sold=snapshot();
      return {encounter,direct,sold,nativeUnits};
    }
    function hireAfterward() {
      if(state.gold<getNextRecruitCost() || !state.shopCandidates.length) return false;
      const size=state.party.length, gold=state.gold, id=state.shopCandidates[0], cost=getNextRecruitCost();
      switchTab("shop");
      el.shopCards.children[0].querySelector(".shop-buy-btn").click();
      return state.party.length===size+1 && state.party.some(p=>p.id===id) && state.gold===gold-cost;
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify(" + expr + ")"))};
}
module.exports={boot};

if(require.main===module){
  test("real heatwave and raider menu frees one spot, preserving HP, paid amount, and other spoiled portions",()=>{
    const g=boot();
    const team=boot().read('build(14,"moderate","team")').team;
    const start=g.read(`prepareRaider(${JSON.stringify(JSON.stringify(team))},2654435761,"abyssreef")`);
    assert.equal(start.before.bag.length,8);
    assert.deepEqual(start.before.bag[0].slice(0,4),["onsen_yolk",2,0,true]);
    const escaped=g.read("settleEscape()");
    assert.equal(escaped.bag.length,7);
    assert.deepEqual(escaped.bag[0].slice(0,4),["onsen_yolk",2,0,true]);
    assert.ok(!escaped.bag.some(e=>e[0]==="cinder_nectar"));
    assert.equal(escaped.gold,start.before.gold);
    assert.deepEqual(escaped.party,start.before.party);
    const next=g.read("pickupAndSellNext("+((2654435761^0xaba335de)>>>0)+")");
    assert.equal(next.encounter.phase,"transition");
    assert.ok(next.nativeUnits>0);
    assert.ok(next.sold.gold>next.direct.gold);
  });

  function stagedEscape(foods, escape=true, roll=.9) {
    const g=boot();
    const input="("+JSON.stringify(foods)+")";
    return g.read(`(()=>{
      camp(13,"abyssreef");state.bag=[];
      for(const [id,count,spoiled] of ${input}){
        for(let i=0;i<count;i++)addIngredientToBag(id);
        if(spoiled)convertToSpoiled(state.bag.find(x=>x.baseId===id));
      }
      Math.random=()=>0;openSurvivalEvent(13);Math.random=()=>${roll};
      el.eventChoices.children[${escape?0:1}].click();
      return snapshot();
    })()`);
  }

  test("only multi-portion curses preserves the previous first-stack choice",()=>{
    const r=stagedEscape([["onsen_yolk",3,true],["cinder_nectar",2,true],["aged_loin",1,false]]);
    assert.deepEqual(r.bag.map(i=>i.slice(0,2)),[["onsen_yolk",2],["cinder_nectar",2],["aged_loin",1]]);
  });

  test("same-slot singles keep original order, with no reroll or loss of chargeable food",()=>{
    const r=stagedEscape([["onsen_yolk",2,true],["cinder_nectar",1,true],["aged_loin",1,true],["sun_jerky",1,false]]);
    assert.deepEqual(r.bag.map(i=>i.slice(0,2)),[["onsen_yolk",2],["aged_loin",1],["sun_jerky",1]]);
  });

  test("unspoiled escape still uses current random loss and the risky failure retains its own random loss",()=>{
    const no=stagedEscape([["onsen_yolk",2,false],["cinder_nectar",1,false]],true,.9);
    assert.deepEqual(no.bag.map(i=>i.slice(0,2)),[["onsen_yolk",2]]);
    const risky=stagedEscape([["onsen_yolk",2,true],["cinder_nectar",1,true]],false,.51);
    assert.deepEqual(risky.bag.map(i=>i.slice(0,2)),[["onsen_yolk",2]]);
    assert.equal(risky.gold,15);
    assert.equal(risky.party[0][1],156);
  });

  test("a single spoiled cooked dish also releases its slot without touching the multi-portion raw curse",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      camp(13,"abyssreef");state.bag=[];
      addIngredientToBag("onsen_yolk");addIngredientToBag("onsen_yolk");convertToSpoiled(state.bag[0]);
      const uid=addDishToBag(TAG_RECIPES.find(x=>x.augment.id==="aug_pressure"),1,"★★");
      convertToSpoiled(state.bag.find(x=>x.uid===uid));
      Math.random=()=>0;openSurvivalEvent(13);el.eventChoices.children[0].click();
      return snapshot();
    })()`);
    assert.deepEqual(r.bag.map(i=>i.slice(0,2)),[["onsen_yolk",2]]);
  });
  test("retained native loot can fund a real paid shop purchase even with less immediate gold",()=>{
    const seed=3041712678;
    const team=boot().read('build(14,"moderate","team")').team;
    const g=boot();
    g.run(`prepareRaider(${JSON.stringify(JSON.stringify(team))},${seed},"sporemire")`);
    const after=g.read("settleEscape()");
    assert.equal(after.gold,34);
    const next=g.read("pickupAndSellNext("+((seed^0xaba335de)>>>0)+")");
    assert.deepEqual([next.direct.gold,next.sold.gold,next.sold.cost],[46,92,70]);
    assert.equal(g.run("hireAfterward()"),true);
    assert.deepEqual(g.read("[state.gold,state.party.length]"),[22,4]);
  });

}
