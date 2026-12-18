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
      getContext: () => ({}), querySelectorAll: () => [],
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
      if(!BIOMES[biome])throw Error("unknown actual biome "+biome);
      state.biomeId=biome;state.visitedEvents.add(floor);state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function offer(id) {
      state.shopCandidates=[id];
      switchTab("shop");
      return el.shopCards.children[0];
    }
    function buy(id) {
      offer(id).querySelector(".shop-buy-btn").click();
      if (!state.party.some(p=>p.id===id)) throw Error("real paid hire failed for " + id);
    }
    function handover(from,to) {
      const idx=state.party.findIndex(p=>p.id===from);
      if(idx<0||state.party[idx].eaten<3||state.party[idx].hp<=0)throw Error("invalid satisfied-donor fixture");
      offer(to).querySelector(".shop-inherit-btn").click();
      el.inheritList.children[idx].click();
      if(state.party[idx].id!==to)throw Error("real paid inheritance failed for " + to);
    }
    function feedRaw(id,ingredient,prime=false) {
      addIngredientToBag(ingredient,prime);
      const item=state.bag.find(x=>x.baseId===ingredient&&!x.isSpoiled&&!x.isDish&&x.isPrime===prime);
      if(!item)throw Error("raw unavailable");
      feedMember(id,item.uid);
      if(state.bag.some(x=>x.uid===item.uid))throw Error("raw not eaten");
    }
    function feedStew(id) {
      for(const ingredient of ["obsidian_rib","cinder_nectar"])addIngredientToBag(ingredient);
      switchTab("cook");
      for(const ingredient of ["obsidian_rib","cinder_nectar"]){
        const i=state.bag.filter(x=>!x.isDish&&!x.isSpoiled).findIndex(x=>x.baseId===ingredient);
        el.cookIngGrid.children[i].click();
      }
      el.btnCookNow.click();
      const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
      if(dish?.baseDishName!=="발광 심해 스튜")throw Error("expected authored stew");
      feedMember(id,dish.uid);
      if(state.bag.some(x=>x.uid===dish.uid))throw Error("stew not eaten");
    }
    function prepare(stacks=2,nova=true,floor=24,biome="obsidianpeak",extra=1) {
      // Staged shop offers, earned-gold budget and held ingredients; no fabricated
      // battle stats, food passives or resonances. Each meal and exchange is paid via UI.
      Math.random=()=>.9;startNewRun();
      camp(8,"saltflats"); state.gold=150;
      buy("kain");buy("serin");
      for(let f=8;f<=11;f++){
        camp(f,"saltflats");
        feedRaw("bardo","salt_scallop");
        if(extra>1)feedRaw("bardo","salt_scallop",true);
        feedRaw("kain",f%2 ? "smoked_eel":"ember_husk");
        if(extra>0)feedRaw("serin","onsen_yolk");
      }
      if(nova)handover("kain","bram");
      for(let f=12;f<=14;f++){
        camp(f,"caldera");
        feedRaw("bardo","onsen_yolk");
        if(extra>1)feedRaw("bardo","chitin_marrow");
        if(nova)feedRaw("bram","ember_husk");
        if(extra>0)feedRaw("serin","ember_husk");
      }
      if(nova)handover("bram","luna");
      const id=nova?"luna":"kain";
      for(let f=15;f<15+stacks;f++){camp(f,"obsidianpeak");feedStew(id);}
      for(let f=15+stacks;extra>0&&f<floor;f++){
        camp(f,biome);
        feedRaw("bardo",biome==="obsidianpeak"?"chitin_marrow":"salt_scallop");
        if(extra>1)feedRaw("bardo","onsen_yolk",true);
        if(f%2===0)feedRaw("serin","ember_husk");
        else feedRaw(id,nova?"obsidian_rib":"smoked_eel");
      }
      camp(floor,biome);
      const unit=state.party.find(p=>p.id===id);
      if(hasPassive(unit,"res_nova")!==nova||getPassiveStacks(unit,"aug_splash")!==stacks)throw Error("wrong dish/resonance setup "+JSON.stringify([unit.passives,stacks,state.stage]));
      return unit;
    }
    function profile(unit) {
      return {id:unit.id,hp:unit.hp,maxHp:unit.maxHp,atk:unit.atk,def:unit.def,spd:unit.spd,crit:unit.crit,
        passives:unit.passives.map(v=>[v.id,v.stacks??null,v.label])};
    }
    const vanillaEnemyAct=enemyAct;
    let aimed=[];
    enemyAct=function(enemy){
      const team=state.party.map(p=>[p.id,p.hp]);
      const result=vanillaEnemyAct(enemy);
      const injury=state.party.map((p,i)=>[p.id,team[i][1]-p.hp]).filter(x=>x[1]>0);
      for(const [id,dmg] of injury)aimed.push([id,dmg,enemy.rangeType,enemy.sprite]);
      return result;
    };
    function put(id,c,r){
      const p=state.party.find(u=>u.id===id);
      state.selectedHunterId=id;selectFormationCell(c,r);
      if(p.gridCol!==c||p.gridRow!==r)throw Error("actual placement failed");
    }
    function arrange(style) {
      if(style==="anchor") {
        put("bardo",1,0);put("serin",0,2);put("kain",0,0);
      } else if(style==="flank") {
        put("bardo",1,0);put("luna",0,2);put("serin",0,0);
      } else if(style==="inverted") {
        put("bardo",0,0);put("serin",1,2);put("kain",0,1);
      }
    }
    function hitFixture(opts={}){
      prepare(0,false,18,"saltflats",0);
      const [tank,shooter,healer]=state.party;
      put(tank.id,1,0);put(shooter.id,opts.twoFronts?1:0,1);put(healer.id,0,2);
      beginBattle();Math.random=()=>.5;
      const foe=state.enemies.find(e=>e.rangeType===(opts.melee?"melee":"ranged"));
      state.enemies=[foe];
      foe.x=780;foe.y=230;foe.atb=99;
      tank.x=opts.boundary?780-opts.boundary:opts.out?390:510;tank.y=230;
      shooter.x=560;shooter.y=200;
      healer.x=opts.melee?727:630;healer.y=230;
      state.party.forEach(p=>p.atb=0);
      if(opts.dead)tank.hp=0;
      const pre=state.party.map(p=>[p.id,p.hp,p.gridCol]);
      aimed=[];
      if(opts.boundary)enemyAct(foe);else stepCombat(1/30);
      return {pre,post:state.party.map(p=>[p.id,p.hp,p.gridCol]),aimed,foe:[foe.rangeType,foe.x,foe.y,foe.atb]};
    }
    function loop(seed) {
      setSeed(seed);beginBattle();
      let frames=0;
      aimed=[];
      while(state.phase==="battle"&&frames++<5400){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("bad arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      }
      const totals={};
      for(const [id,dmg,kind] of aimed) {
        if(!totals[id])totals[id]={ranged:0,melee:0};
        totals[id][kind]+=dmg;
      }
      return {phase:state.phase,frames,ranged:aimed.filter(x=>x[2]==="ranged").slice(0,4),totals,
        wave:state.subWave,hp:state.party.map(p=>[p.id,p.hp,p.maxHp]),fallen:state.party.filter(p=>p.hp<=0).map(p=>p.id),drop:state.groundDrops.filter(d=>!d.collected).map(d=>d.ingId)};
    }
    function replay(seed,floor=24,biome="saltflats",style="flank",extra=1,stack=0) {
      prepare(stack,style==="flank",floor,biome,extra);
      arrange(style);
      const opening=state.party.map(u=>[u.id,u.hp,u.maxHp,u.atk,u.def,u.spd,u.gridCol,u.gridRow]);
      return {opening,...loop(seed)};
    }
    function natural(seed,biome="saltflats",ceiling=6,style="natural") {
      const ids=Object.keys(BIOMES);
      let draw=0;Math.random=()=>draw++===0?(ids.indexOf(biome)+.25)/ids.length:.9;
      startNewRun();
      if(state.biomeId!==biome)throw Error("unexpected origin biome");
      const rounds=[];
      for(let f=1;f<=ceiling;f++){
        rounds.push(loop((seed^Math.imul(f,1013904223))>>>0));
        if(state.phase!=="transition"||f===ceiling)break;
        Math.random=()=>.9;testSettle();
        if(state.party.length<3) {
          const choice=["serin","kain","luna","bram","arin"].find(id=>state.shopCandidates.includes(id));
          const price=getNextRecruitCost();
          for(const x of [...state.bag].filter(i=>!i.isSpoiled).sort((a,b)=>getSellPrice(b)-getSellPrice(a))){
            for(let n=x.qty;n>0&&state.gold<price;n--)sellItem(x.uid);
          }
          if(choice&&state.gold>=price){
            switchTab("shop");
            const i=state.shopCandidates.indexOf(choice);
            el.shopCards.children[i].querySelector(".shop-buy-btn").click();
            if(!state.party.some(p=>p.id===choice))throw Error("quoted real camp offer not available");
          }
        }
        if(style==="anchor"&&state.party.some(p=>p.id==="kain")&&state.party.some(p=>p.id==="serin"))arrange("anchor");
        const p=state.party[0];
        for(const x of [...state.bag].filter(i=>!i.isSpoiled)) for(let n=x.qty;n>0&&p.fullness<2;n--)feedMember(p.id,x.uid);
      }
      return {rounds,stage:state.stage};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")"))};
}
module.exports={boot};

if(require.main===module){
  test("the actual in-range ranged hit is redirected from a closer backliner to deployed Bardo",()=>{
    const r=boot().read("hitFixture()");
    assert.deepEqual(r.pre,[["bardo",195,1],["kain",96,0],["serin",115,0]]);
    assert.deepEqual(r.aimed,[["bardo",6,"ranged","eel"]]);
    assert.deepEqual(r.post,[["bardo",189,1],["kain",96,0],["serin",115,0]]);
  });
  test("a second eligible deployed front unit is preferred by shortest distance within that group",()=>{
    const r=boot().read("hitFixture({twoFronts:true})");
    assert.deepEqual(r.aimed,[["kain",47,"ranged","eel"]]);
    assert.equal(r.post[2][1],115);
  });
  test("a downed or out-of-range front member never draws ranged fire away from Serin",()=>{
    const g=boot();
    for(const w of ["dead","out"]){
      const r=g.read(`hitFixture({${w}:true})`);
      assert.deepEqual(r.aimed,[["serin",44,"ranged","eel"]]);
      assert.equal(r.post[2][1],71);
    }
  });
  test("shot range is inclusive at the actual 330 boundary and never chases an ineligible front",()=>{
    const g=boot();
    assert.deepEqual(g.read("hitFixture({boundary:330}).aimed"),[["bardo",6,"ranged","eel"]]);
    assert.deepEqual(g.read("hitFixture({boundary:331}).aimed"),[["serin",44,"ranged","eel"]]);
  });
  test("ordinary melee target preference stays nearest",()=>{
    const r=boot().read("hitFixture({melee:true})");
    assert.deepEqual(r.aimed,[["serin",37,"melee","scorpion"]]);
  });
  test("legal rear deployment of a paid Nova heir actually clears F24 with the flanker alive",()=>{
    const r=boot().read('replay(2654435761,24,"saltflats","flank",1,0)');
    assert.deepEqual(r.opening.map(x=>[x[0],x[6],x[7]]),[["bardo",1,0],["luna",0,2],["serin",0,0]]);
    assert.deepEqual(r.fallen,[]);
    assert.deepEqual(r.hp,[["bardo",492,762],["luna",86,140],["serin",280,315]]);
    assert.equal(r.totals.luna.ranged,0);
    assert.equal(r.phase,"transition");
    assert.equal(r.frames,129);
  });
}
