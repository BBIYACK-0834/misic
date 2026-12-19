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
      return state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.crit,p.gridCol,p.gridRow]);
    }
    function own(stock){
      const map=state.bag.map(p=>[p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isPrime,!!p.isSpoiled]);
      return {stage:state.stage,biome:state.biomeId,phase:state.phase,party:wear(),floorGold:state.gold,bag:map,shop:[...state.shopCandidates]};
    }
    function train(floor,seed,profile){
      setSeed(21317652);
      state.gold=70;state.bag=[];state.groundDrops=[];
      const last=profile==="healing"?"serin":"kain";
      camp(1,"saltflats");state.shopCandidates=["marco",last];
      if(!shopAction("marco")||!shopAction(last))throw Error("native hire failed");
      for(let f=1;f<floor;f++){
        if(profile==="sparse"?f%5!==1:f%2===0)continue;
        const setupZones=["saltflats","aurorasea","caldera","abyssreef","prismcavern"];
        const zone=setupZones[Math.floor((f-1)/10)%setupZones.length];
        camp(f,zone);
        const [front,back]=BIOMES[zone].monsters.map(m=>m.dropTable.common);
        serve("bardo",front,f%3===1);
        if(f%5===0)serve("bardo",front,true);
        serve("marco",back,f%3===1);
        serve(last,last==="serin"&&f%3===1?front:back,f%5===0);
        state.bag=[];state.groundDrops=[];
      }
      setSeed(seed^0x2195111);
      state.party.forEach(p=>p.hp=p.maxHp);
      state.biomeId="saltflats";
      state.visitedEvents.add(floor);
      state.visitedEvents.add(floor+1);
    }
    function offerSummary(){
      const cards=el.biomeChoiceCards.children;
      return cards.map(card=>{
        const html=card.innerHTML;
        const name=html.split('class="bc-name">')[1]?.split("<")[0];
        const zone=Object.values(BIOMES).find(b=>b.name===name);
        const line=html.split('class="bc-drops bc-threat">')[1]?.split("</div>")[0]?.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim()||null;
        const preview=zone&&typeof getScoutEncounterPreview==="function"?getScoutEncounterPreview(zone,state.stage):null;
        return {id:zone?.id??null,preview,line};
      });
    }
    function game(seed,settleVictory=true){
      setSeed(seed);
      el.btnStartBattle.click();
      let ticks=0,firstEnemyAct=null;
      const raw=enemyAct;
      enemyAct=(e)=>{
        const prior=state.party.map(p=>p.hp);
        raw(e);
        if(firstEnemyAct===null){
          const i=state.party.findIndex((p,i)=>p.hp<prior[i]);
          if(i>=0)firstEnemyAct=[ticks,e.id,state.party[i].id,prior[i]-state.party[i].hp];
        }
      };
      while(state.phase==="battle"&&ticks++<10000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid arena");
        state.hitSparks.length=state.projectiles.length=state.floatTexts.length=state.slashEffects.length=0;
      }
      enemyAct=raw;
      const beforeSettle={phase:state.phase,ticks,wave:state.subWave,stage:state.stage,firstEnemyAct,party:wear(),
        enemies:state.enemies.map(e=>[e.id,e.hp,e.atk,e.def]),gold:state.gold,drops:state.groundDrops.filter(d=>!d.collected).map(d=>[d.ingId,!!d.isPrime])};
      if(state.phase==="transition"&&settleVictory)testSettle();
      return {beforeSettle,after:own(),rng:Math.random()};
    }
    function scoped(floor,seed,profile,which,mode){
      train(floor,seed,profile);
      state.mode=mode;
      // Begins exactly at the shift entry point with paid, full-health survivors.
      // Earlier fights are staged; stop event interrupts to isolate this choice.
      enterPrepStage(floor);
      if(state.phase!=="biomeChoice")throw Error("native Marco choice did not open");
      const options=offerSummary(),before=own(),recent=[...state.recentBiomes];
      const winner=options[which];
      el.biomeChoiceCards.children[which].click();
      if(state.phase!=="prep"||state.biomeId!==winner.id)throw Error("paid navigator choice did not create expected prep");
      const encounter=state.enemies.map(m=>({type:m.rangeType,hp:m.hp,atk:m.atk,def:m.def,x:m.x,y:m.y,atb:m.atb}));
      const setup=own();
      const ended=game(seed);
      return {options,before,recent,selected:winner.id,setup,encounter,ended};
    }
  `);
  return {run,storage,read:(expr)=>JSON.parse(run("JSON.stringify("+expr+")")),fire};
}
module.exports={boot};

if(require.main===module){
  test("actual stage-11 named options show exact original HP/ATK and the variable third slot",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      camp(11,"saltflats");openBiomeChoiceModal([BIOMES.saltflats,BIOMES.prismcavern]);
      const before=offerSummary();
      el.biomeChoiceCards.children[1].click();
      return {before,after:state.enemies.map(m=>[m.rangeType,m.hp,m.atk])};
    })()`);
    assert.deepEqual(r.before.map(o=>o.id),["saltflats","prismcavern"]);
    const p=r.before[1].preview;
    assert.equal(p.count,3);
    assert.equal(p.random,1);
    assert.deepEqual(p.shown.map(x=>[x.range,x.hp,x.atk]),r.after.slice(0,2).map(([t,h,a])=>[t==="melee"?"근":"원",h,a]));
    assert.match(r.before[1].line,/11F 첫 전투 · 3마리.*\[근\].*\[원\].*추가 1마리 종류 무작위.*지형·방어 적용 전/s);
  });

  test("all 22 biomes and four cycle floors agree with actual spawn and use zero draws when only reading the preview",()=>{
    const g=boot();
    const rows=g.read(`(()=>{
      const result=[];
      for(const b of Object.values(BIOMES))for(const f of [11,21,31,51]){
        state.stage=f;
        state.biomeId=b.id;
        let draws=0;Math.random=()=>{draws++;return .75;};
        openBiomeChoiceModal([b]);
        const preview=offerSummary()[0], before=draws;
        const pack=spawnEnemiesForSubWave(f,1,false);
        result.push([preview, before, pack.map(m=>[m.rangeType,m.hp,m.atk]),draws]);
      }return result;
    })()`);
    assert.equal(rows.length,88);
    for(const [card,used,pack,draws] of rows){
      assert.equal(used,0);
      const p=card.preview;
      assert.equal(p.count,pack.length);assert.equal(p.random,pack.length-2);
      assert.deepEqual(p.shown.map(x=>[x.range,x.hp,x.atk]),pack.slice(0,2).map(([t,h,a])=>[t==="melee"?"근":"원",h,a]));
      assert.ok(draws>=pack.length);
    }
  });

  test("real boss victory settlement opens the 11F Scout choice, not a premature 10F preview",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      train(10,1013904226,"healing");camp(10,"saltflats");
      const setup=state.party.map(p=>p.id);
      const fight=game(1013904226);
      return {setup,fight,cards:offerSummary()};
    })()`);
    assert.ok(r.setup.includes("marco"));
    assert.equal(r.fight.beforeSettle.phase,"transition");
    assert.equal(r.fight.beforeSettle.wave,2);
    assert.deepEqual([r.fight.after.stage,r.fight.after.phase,r.cards.length],[11,"biomeChoice",2]);
    assert.ok(r.fight.after.party.every(p=>p[1]===p[2]));
    assert.ok(r.cards.every(x=>x.line.includes("11F 첫 전투")));
  });

  test("both modes and actual candidate positions produce the promise without turning it into enemy damage",()=>{
    for(const mode of ["classic","endless"])for(const option of [0,1]){
      const r=boot().read(`scoped(21,2654435761,"damage",${option},"${mode}")`);
      const card=r.options[option],p=card.preview;
      assert.equal(r.selected,card.id);
      assert.equal(p.count,r.encounter.length);
      assert.equal(p.random,3);
      assert.deepEqual(p.shown.map(m=>[m.hp,m.atk]),r.encounter.slice(0,2).map(m=>[m.hp,m.atk]));
      assert.ok(card.line.includes("기본 ATK"));
      assert.equal(r.setup.stage,21);
    }
  });

  test("without Marco no biome choice is displayed and a normal shift still spawns the native first wave",()=>{
    const g=boot();
    const r=g.read(`(()=>{
      setSeed(2027808452);state.visitedEvents.add(11);enterPrepStage(11);
      return {state:own(),count:state.enemies.length,choices:el.biomeChoiceCards.children.length};
    })()`);
    assert.equal(r.state.phase,"prep");assert.equal(r.count,3);assert.equal(r.choices,0);
  });
}
