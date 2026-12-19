const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const root = process.env.MISIC_GAME_ROOT || path.resolve(__dirname, "..");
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
    function snapshot(){
      return {floor:state.stage,biome:state.biomeId,phase:state.phase,gold:state.gold,party:state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.eaten,p.fullness]),
        currentBag:state.bag.map(p=>[p.baseId||p.baseDishName,p.qty,p.freshness,!!p.isPrime,!!p.isSpoiled,getSellPrice(p)])};
    }
    function initialize(zone,seed){
      setSeed(seed);
      const rng=Math.random,index=Object.keys(BIOMES).indexOf(zone);
      let first=true;
      Math.random=()=>first?(first=false,(index+.2)/Object.keys(BIOMES).length):rng();
      startNewRun();
      if(state.biomeId!==zone)throw Error("unexpected region");
      for(let f=2;f<=12;f++)state.visitedEvents.add(f);
      state.biomeTransitionDone.add(11);
    }
    function fights(seed,settle=true) {
      setSeed(seed);el.btnStartBattle.click();
      let ticks=0;
      let bonus=null;
      const old=onBattleVictory;
      onBattleVictory=()=>{
        const count=state.groundDrops.length;
        old();
        if(state.groundDrops.length>count){
          const d=state.groundDrops[count];
          bonus=[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY];
        }
      };
      while(state.phase==="battle"&&ticks++<8000){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error("invalid native arena");
        state.hitSparks.length=state.projectiles.length=state.slashEffects.length=state.floatTexts.length=0;
      }
      onBattleVictory=old;
      const enemyDrops=state.groundDrops.slice(0,state.groundDrops.length-(bonus?1:0)).map(d=>[d.ingId,!!d.isPrime,d.x,d.y,d.vx,d.vy,d.groundY]);
      const phase=state.phase, party=state.party.map(p=>[p.id,p.hp,p.maxHp,p.atk,p.def,p.spd,p.hitCount]), lootCount=state.dropsThisStage;
      const g=state.gold,step=state.subWave;
      if(phase==="transition"&&settle){
        testSettle();
        state.groundDrops=state.groundDrops.filter(p=>!p.collected);
      }
      return {phase,ticks,step,party,enemyDrops,bonus,lootCount,goldBeforeSettle:g,after:settle?snapshot():null,rng:Math.random()};
    }
    function legalPairs(){
      const raws=state.bag.filter(x=>!x.isDish&&!x.isSpoiled&&x.qty>0);
      const result=[];
      for(let i=0;i<raws.length;i++)for(let j=i;j<raws.length;j++){
        const [a,b]=[raws[i],raws[j]];
        if(a.cat===b.cat&&(i!==j||a.qty>=2)&&getRecipeResult(a,b)?.name===GENERIC_STEW_NAME)result.push([a,b]);
      }
      return result;
    }
    function pairButtons(){
      return el.recipeList.children.flatMap(r=>r.children.filter(x=>x.className?.includes("stew-pair-btn")));
    }
    function slotView(){
      return {cook:state.cooksLeftThisStage, pot:[...state.potUids],stash:snapshot().currentBag,
        discovered:[...state.discoveredDishes],gold:state.gold,books:el.recipeList.children.map(r=>r.textContent||r.innerHTML),
        names:pairButtons().map(b=>b.textContent),hint:el.potResultBox.textContent};
    }
    function choosePair(index,viaBook){
      const pairs=legalPairs();
      if(!pairs[index])throw Error("pair missing");
      const [a,b]=pairs[index];
      const before=slotView();
      if(viaBook)pairButtons()[index].click();
      else{addToPot(a.uid);addToPot(b.uid);}
      const ready=slotView();
      if(ready.pot[0]!==a.uid||ready.pot[1]!==b.uid)throw Error("wrong portions selected");
      el.btnCookNow.click();
      const dish=state.bag.find(i=>i.uid===state.selectedBagUid);
      return {before,ready,after:slotView(),parts:[a,b].map(i=>[i.baseId,i.freshness,!!i.isPrime,getSellPrice(i)]),
        dish:dish?[dish.baseDishName,dish.qualityLabel,dish.healPct,dish.hp,dish.atk,dish.def,dish.sellPrice]:null};
    }
    function discoverByCooking(zone="saltflats"){
      camp(1,zone);
      const a=gain("salt_scallop");
      gain("salt_scallop");
      if(legalPairs().length!==1)throw Error("two actual portions are required");
      const q=choosePair(0,false);
      if(q.dish[0]!==GENERIC_STEW_NAME)throw Error("fresh discovery failed");
      state.bag=[];state.groundDrops=[];
      return q;
    }
    function makeFixture(known=true,layout="single",mode="book",index=0){
      if(known)discoverByCooking();
      camp(4,"saltflats");
      const a=gain("salt_scallop");
      if(layout==="single"||layout==="mixed"){
        gain("salt_scallop");
      }
      if(layout==="mixed"){
        gain("salt_scallop",true);gain("chitin_marrow");
        gain("smoked_eel");gain("smoked_eel",true);
      }
      if(layout==="short"){
        gain("smoked_eel");
      }
      if(layout==="spoiled"){
        convertToSpoiled(a);gain("chitin_marrow");renderCookTab();
      }
      if(layout==="spent"){
        gain("salt_scallop");state.cooksLeftThisStage=0;renderCookTab();
      }
      return mode==="book"||mode==="manual"?choosePair(index,mode==="book"):slotView();
    }
    function fastestChoice(pairs){
      // Replay policy only: seek strongest recovery tier, then preserve more cash on equal quality.
      return pairs.map(([a,b],idx)=>[idx,getFreshnessQuality(a,b).mult,getSellPrice(a)+getSellPrice(b)])
        .sort((a,b)=>b[1]-a[1]||a[2]-b[2]||a[0]-b[0])[0]?.[0];
    }
    function growOrdinarily(){
      const cost=getNextRecruitCost();
      const priority=["serin","kain","bram","arin","mina","marco","luna"];
      if(state.party.length<2&&state.gold>=cost){
        const id=priority.find(i=>state.shopCandidates.includes(i));if(id)shopAction(id);
      }
      if(state.stage%2===0&&!legalPairs().length){
        for(const p of state.party){
          const food=state.bag.find(x=>!x.isDish&&!x.isSpoiled);
          if(food&&p.hp>0)feedMember(p.id,food.uid);
        }
      }
    }
    function testRoute(zone,seed,goal,earlier,action){
      if(earlier)discoverByCooking(zone);
      initialize(zone,seed);
      const records=[];
      let tested=false;
      for(let f=1;f<=goal;f++){
        growOrdinarily();
        const person=state.party.filter(p=>p.hp>0&&p.fullness===0).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)[0];
        const pairs=legalPairs();
        const knew=state.discoveredDishes.has(GENERIC_STEW_NAME);
        const usable=!!(knew&&pairs.length&&state.cooksLeftThisStage>0);
        const hasMeal=state.bag.find(x=>x.isDish&&!x.isSpoiled&&x.baseDishName===GENERIC_STEW_NAME);
        const critical=person&&person.hp<=Math.round(person.maxHp*.48);
        let q=null, healed=null, decision=false;
        const before=snapshot();
        if(!tested&&usable&&critical&&!hasMeal){
          tested=true;decision=true;
          if(action!=="skip"){
            q=choosePair(fastestChoice(pairs),action==="book");
            const hp=person.hp;
            feedMember(person.id,state.selectedBagUid);
            healed=[person.id,hp,person.hp,person.maxHp];
          }
        }else if(!knew&&pairs.length&&state.cooksLeftThisStage>0){
          q=choosePair(fastestChoice(pairs),false);
          if(critical){
            const hp=person.hp;feedMember(person.id,state.selectedBagUid);healed=[person.id,hp,person.hp,person.maxHp];
          }
        }else if(critical&&hasMeal){
          const hp=person.hp;feedMember(person.id,hasMeal.uid);healed=[person.id,hp,person.hp,person.maxHp];
        }
        const b=fights((seed+Math.imul(4919573,f))>>>0,true);
        records.push({floor:f,before,knew,usable,count:pairs.length,knownRows:knew?pairButtons().length:0,critical:!!critical,decision,q,healed,b});
        if(b.phase!=="transition")break;
        if(decision)break;
      }
      return records;
    }
    function pressured(zone,seed,floor,profile,action){
      discoverByCooking(zone);
      setSeed(seed);camp(1,zone);state.gold=25;state.shopCandidates=["kain"];shopAction("kain");
      const parts=BIOMES[zone].monsters.map(m=>m.dropTable.common);
      for(let f=2;f<floor;f+=2){
        camp(f,zone);serve("bardo",parts[0]);serve("kain",parts[1]);
      }
      state.bag=[];state.groundDrops=[];
      camp(floor,zone);state.visitedEvents.add(floor+1);state.biomeTransitionDone.add(floor+1);
      const donor=state.party[0];donor.hp=Math.round(donor.maxHp*profile);
      const item=gain(parts[0]);gain(parts[0]);gain(parts[0],true);
      const before=snapshot();
      const q=action==="skip"?null:choosePair(fastestChoice(legalPairs()),action==="book");
      const healed=q?(feedMember(donor.id,state.selectedBagUid),[donor.hp,donor.maxHp]):null;
      return {before,q,healed,b:fights((seed^0x12f0082)>>>0,true)};
    }
  `);
  const result=(expr)=>JSON.parse(run(`JSON.stringify((${expr}))`));
  return {result,run,storage};
}

if (require.main === module) {
  test("no unlearned stew information beyond the valid same-taste hint; genuine discovery reveals same-UID x2",()=>{
    const x=boot();
    const before=x.result('makeFixture(false,"single","view")');
    assert.equal(before.discovered.length,0);
    assert.equal(before.names.length,0);
    assert.match(before.hint,/같은 맛 재료도 요리/);
    const after=boot().result('makeFixture(true,"single","view")');
    assert.equal(after.names.length,1);
    assert.match(after.names[0],/×2/);
  });
  test("only explicit selection stages the same quality/raw portions and neither charges nor cooks",()=>{
    const x=boot().result('makeFixture(true,"mixed","book",2)');
    const y=boot().result('makeFixture(true,"mixed","manual",2)');
    assert.ok(x.before.names.length>=5);
    assert.equal(x.ready.cook,x.before.cook);
    assert.deepEqual(x.ready.stash,x.before.stash);
    assert.equal(x.ready.gold,x.before.gold);
    assert.deepEqual(x.ready.pot,y.ready.pot);
    assert.deepEqual(x.dish,y.dish);
    assert.deepEqual(x.after.stash,y.after.stash);
  });
  test("one portion per flavor, a spoiled input, and spent cooking never show an actionable pair",()=>{
    for(const kind of ["short","spoiled","spent"]){
      const t=boot().result(`makeFixture(true,${JSON.stringify(kind)},"view")`);
      assert.equal(t.names.length,0);
      assert.ok(t.books.some(x=>/전골/.test(x)));
    }
  });
  test("a detached choice for quantities sold meanwhile does not fill stale pot slots",()=>{
    const t=boot().result(`(function(){
      makeFixture(true,"single","view");
      const b=pairButtons()[0], p=state.bag[0];
      sellItem(p.uid);
      b.click();return slotView();
    })()`);
    assert.deepEqual(t.pot,[null,null]);assert.equal(t.cook,1);assert.equal(t.names.length,0);
  });
  test("stew recommendation never auto-replaces an already prepared pot, sells, or consumes",()=>{
    const t=boot().result(`(function(){
      makeFixture(true,"mixed","view");
      const p=legalPairs()[0];addToPot(p[0].uid);addToPot(p[1].uid);
      const old=slotView();renderCookTab();return [old,slotView()];
    })()`);
    assert.deepEqual(t[0],t[1]);
  });

  test("native 6F Abyssreef uses real learned stew and saves the same hunters as manual pairing",()=>{
    const source='testRoute("abyssreef",467826142,9,false,';
    const shown=boot().result(source+'"book").at(-1)');
    const plain=boot().result(source+'"manual").at(-1)');
    const skipped=boot().result(source+'"skip").at(-1)');
    assert.equal(shown.floor,6);assert.equal(shown.knew,true);
    assert.deepEqual(shown.q.parts,[["pearl_claw",1,false,12],["pearl_claw",2,false,19]]);
    assert.deepEqual(shown.q.dish,plain.q.dish);
    assert.deepEqual(shown.healed,["bardo",48,118,352]);
    assert.deepEqual(shown.b,plain.b);
    assert.equal(shown.b.phase,"transition");assert.equal(skipped.b.phase,"ended");
  });
}
module.exports={boot};
