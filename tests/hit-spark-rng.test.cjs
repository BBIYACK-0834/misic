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
  const fire = (ms) => {
    const entry=[...timers].find(([,t])=>t.delay===ms);
    if(!entry) throw Error("No timer "+ms);
    timers.delete(entry[0]);entry[1].fn();
  };
  Object.assign(ctx,{ testSettle:()=>fire(750) });
  run(`
    function setSeed(seed) {
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    }
    function camp(floor,biome) {
      state.biomeId=biome; state.visitedEvents.add(floor); state.biomeTransitionDone.add(floor);
      enterPrepStage(floor);
    }
    function gain(id,prime=false){
      spawnGroundDrop(id,620,235,prime);
      collectDrop(state.groundDrops.at(-1));
      const loot=state.bag.findLast(x=>x.baseId===id&&!x.isSpoiled&&!!x.isPrime===prime);
      if(!loot)throw Error("no usable loot "+id);
      return loot;
    }
    function serve(id,food,prime=false){
      const x=gain(food,prime);
      feedMember(id,x.uid);
    }
    function readParty(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.gridCol,p.gridRow,p.eaten,p.fullness,p.passives.map(x=>[x.id,x.stacks||1])]);
    }
    function shopAction(id,action="buy"){
      switchTab("shop");
      const index=state.shopCandidates.indexOf(id);
      if(index<0)return false;
      el.shopCards.children[index].querySelector(".shop-"+action+"-btn").click();
      return true;
    }
    function wear(){
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.crit,p.hitCount,p.atb,Math.round(p.x*100),Math.round(p.y*100)]);
    }
    function cosmeticDensity(mult){
      const original=spawnHitSparks;
      let calls=0,particles=0;
      spawnHitSparks=(x,y,color,count=6)=>{
        calls++;
        particles+=count*mult;
        original(x,y,color,count*mult);
      };
      return ()=>{spawnHitSparks=original;return {calls,particles};};
    }
    function openingHit(zone,seed,density) {
      setSeed((seed^0x219037)>>>0);
      camp(1,zone);
      const [h]=state.party,[e]=state.enemies;
      el.btnStartBattle.click();
      h.x=e.x-45;h.y=e.y;h.atb=99;
      e.hp=1;
      const endCosmetics=cosmeticDensity(density);
      setSeed(seed);
      stepCombat(1/30);
      const vfx=endCosmetics();
      const damage=state.battleStats.bardo.dmg;
      const loot=state.groundDrops.filter(x=>!x.collected).map(d=>[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY]);
      return {damage,loot,vfx,party:wear(),foe:state.enemies.map(e=>[e.id,e.hp,e.dropped]),rng:Math.random()};
    }
    function train(floor,zone,team) {
      Math.random=()=>.91;
      state.gold=team==="mixed"?70:0;state.bag=[];state.groundDrops=[];
      camp(1,zone);
      if(team==="mixed"){
        state.shopCandidates=["bram","kain"];
        if(!shopAction("bram")||!shopAction("kain"))throw Error("failed paid team build");
      }
      for(let f=1;f<floor;f++){
        if(f%2===0)continue;
        camp(f,zone);
        const [a,b]=BIOMES[zone].monsters.map(m=>m.dropTable.common);
        serve("bardo",a,f%3===1);
        if(team==="mixed"){
          serve("bram",a,true);serve("kain",b);
        }
        state.bag=[];state.groundDrops=[];
      }
      if(team==="mixed"){
        camp(floor-1,zone);
        addToPot(gain("smoked_eel").uid);addToPot(gain("aged_loin").uid);el.btnCookNow.click();
        const dish=state.bag.find(x=>x.uid===state.selectedBagUid);
        if(!dish?.isDish)throw Error("native cooked optional augment did not resolve");
        // Set a new staged prep before serving to respect the floor's meal budget.
        camp(floor,zone);feedMember("bram",dish.uid);
      }else camp(floor,zone);
    }
    function attempt(zone,floor,seed,team,density){
      train(floor,zone,team);
      state.visitedEvents.add(floor+1);state.biomeTransitionDone.add(floor+1);
      const support=state.party.length>1;
      state.party.forEach(p=>p.hp=Math.max(1,Math.round(p.maxHp*(support?0.65:0.55))));
      setSeed((seed^0x63fa2732)>>>0);state.enemies=spawnEnemiesForSubWave(floor,1,false);
      const opening=wear(),start=state.enemies.map(e=>[e.id,e.hp,e.atk,e.def,e.atb]);
      setSeed(seed);
      const endCosmetics=cosmeticDensity(density), old=checkMonsterDeath;
      const kills=[];
      let ticks=0;
      checkMonsterDeath=(target)=>{
        const n=state.groundDrops.length, fresh=target.hp<=0&&!target.dropped;
        old(target);
        if(fresh)kills.push([state.subWave,ticks,target.id,state.groundDrops.slice(n).map(p=>[p.ingId,!!p.isPrime])]);
      };
      el.btnStartBattle.click();
      let firstTick=0;
      while(state.phase==="battle"&&ticks++<7500){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid native 1060×340 arena");
        if(!firstTick&&state.party.some(p=>p.hitCount>0))firstTick=ticks;
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      checkMonsterDeath=old;
      const vfx=endCosmetics();
      const result={opening,start,phase:state.phase,wave:state.subWave,firstTick,ticks,kills,party:wear(),foe:state.enemies.map(e=>[e.id,e.hp]),stats:state.battleStats,gold:state.gold,
        physicalLoot:state.groundDrops.map(d=>[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY])};
      let settle=null;
      if(state.phase==="transition"){
        testSettle();
        settle={party:wear(),gold:state.gold,stage:state.stage,fallen:state.fallenCount,offers:state.shopCandidates,bag:state.bag.map(p=>[p.baseId,p.qty,p.freshness,!!p.isPrime,!!p.isSpoiled])};
      }
      return {vfx,result,settle,rng:Math.random()};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("zero gameplay draws from sparks at 0/5/8/10 and doubled budgets",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      let gameDraws=0;Math.random=()=>{gameDraws++;return .5;};
      const counts=[0,5,8,10,20];const samples=[];
      for(const n of counts){
        state.hitSparks=[];
        spawnHitSparks(400,236,"#ffd43b",n);
        if(state.hitSparks.length!==n)throw Error("density changed");
        state.hitSparks.forEach(p=>samples.push([p.x,p.y,p.color,Math.hypot(p.vx,p.vy),p.size,p.life]));
      }
      return {gameDraws,samples};
    })()`);
    assert.equal(r.gameDraws,0);
    assert.equal(r.samples.length,43);
    assert.ok(r.samples.every(([x,y,color,speed,size,life])=>x===400&&y===236&&color==="#ffd43b"&&speed>=75&&speed<190&&size>=2.5&&size<5&&life>=.35&&life<.5));
    assert.ok(new Set(r.samples.map(p=>p[3])).size>35);
  });

  test("actual damage and a dropped item's material, grade, and physical trajectory survive density changes",()=>{
    const g=boot();
    for(const z of ["saltflats","caldera","abyssreef"]){
      const results=[0,1,2].map(mult=>g.read(`(()=>{
        startNewRun();return openingHit("${z}",2654435761,${mult});
      })()`));
      const comparable=results.map(({vfx,...r})=>r);
      assert.equal(new Set(comparable.map(x=>JSON.stringify(x))).size,1);
      assert.ok(results[0].damage>0);
      assert.equal(results[0].vfx.particles,0);
      assert.ok(results[1].vfx.particles>0);
      assert.equal(results[2].vfx.particles,2*results[1].vfx.particles);
    }
  });

  test("actual pickup geometry still uses its existing gameplay dice and doesn't depend on spark controls",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      function once(n){
        state.groundDrops=[];
        let draws=0;const rolls=[.1,.4,.3];
        Math.random=()=>rolls[draws++]??.8;
        spawnHitSparks(650,216,"#f80",n);
        spawnGroundDrop("salt_scallop",650,210,true);
        const d=state.groundDrops[0];collectDrop(d);
        return {draws,vx:d.vx,vy:d.vy,y:d.groundY,prime:d.isPrime,bag:state.bag.find(x=>x.baseId==="salt_scallop")?.isPrime};
      }
      return [once(0),once(20)];
    })()`);
    assert.deepEqual(r[0],r[1]);
    assert.deepEqual(r[1],{draws:3,vx:-58,vy:-227,y:221.2,prime:true,bag:true});
  });

  test("ordinary and two-wave native timelines preserve damage, cooldowns, drops, and settlement",()=>{
    const g=boot();
    for(const [z,f,t] of [["saltflats",4,"solo"],["prismcavern",7,"mixed"],["caldera",10,"mixed"],["sulfurbadlands",10,"solo"]]){
      const outputs=[0,1,2].map(n=>g.read(`(()=>{
        startNewRun();return attempt("${z}",${f},2027808452,"${t}",${n});
      })()`));
      const mech=(x)=>({result:x.result,settle:x.settle,rng:x.rng});
      assert.deepEqual(mech(outputs[0]),mech(outputs[1]));
      assert.deepEqual(mech(outputs[1]),mech(outputs[2]));
      assert.ok(outputs[1].vfx.particles>0);
    }
  });
}
