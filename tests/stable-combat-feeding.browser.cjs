// Run with Node.js, Playwright, and Chromium (PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH if needed).
// node tests/stable-combat-feeding.browser.cjs <stock checkout> [comparison count per region]
const assert = require("node:assert/strict");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const {chromium} = require("playwright");

const patch = path.resolve(__dirname,"..");
const stock = path.resolve(process.argv[2]);
const count = Number(process.argv[3] || 48);

async function open(browser, root) {
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route(/^https?:/, route=>route.abort());
  await context.addInitScript(()=>{
    window.requestAnimationFrame=()=>0;
    const callbacks=[];
    const native=window.setTimeout;
    window.setTimeout=(fn,delay,...args)=>delay===750 ? callbacks.push(()=>fn(...args)) : native(fn,delay,...args);
    window.runVictory=()=>{const cb=callbacks.shift();if(!cb)throw Error("No scheduled victory");cb();};
  });
  const page=await context.newPage();
  await page.goto(pathToFileURL(path.join(root,"index.html")).href);
  await page.evaluate(()=>{
    state.speed=1; sfx.enabled=false;
    const engine={
      seed(seed){Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};},
      step(){
        stepCombat(1/30);
        if(canvas.width!==1060||canvas.height!==340||![...state.party,...state.enemies].every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)))throw Error("Invalid arena");
        state.hitSparks.length=0;state.projectiles.length=0;state.floatTexts.length=0;state.slashEffects.length=0;
      },
      finish(){
        let steps=0;while(state.phase==="battle"&&steps++<5400)engine.step();
        return {phase:state.phase,hp:state.party[0]?.hp,steps};
      },
      begin(seed,floor){engine.seed((seed^Math.imul(floor,1013904223))>>>0);beginBattle();},
      openRun(seed,biome){
        const index=Object.keys(BIOMES).indexOf(biome);
        let opening=true;
        Math.random=()=>{if(!opening)return .9;opening=false;return (index+.25)/Object.keys(BIOMES).length;};
        state.uidCounter=1; // independent comparable run ids across each browser sample
        startNewRun();
        const ids=BIOMES[biome].monsters.map(e=>e.dropTable.common);
        let dishUid=null;
        for(let floor=1;floor<=3;floor++){
          engine.begin(seed,floor);
          if(engine.finish().phase!=="transition")return null;
          Math.random=()=>.9;runVictory();
          if(floor===1){
            const ingredients=ids.map(id=>state.bag.find(i=>i.baseId===id&&!i.isSpoiled));
            if(ingredients.some(i=>!i))return null;
            ingredients.forEach(i=>addToPot(i.uid));
            cookNow(); dishUid=state.bag.find(i=>i.isDish)?.uid;
          }else if(floor===2){
            const p=state.party[0];
            for(const i of [...state.bag].filter(i=>!i.isDish&&!i.isSpoiled))
              for(let q=i.qty;q>0&&p.fullness<2;q--)feedMember(p.id,i.uid);
          }
        }
        const dish=state.bag.find(i=>i.uid===dishUid&&!i.isSpoiled);
        if(!dish)throw Error("No original crafted meal");
        engine.begin(seed,4);
        const p=state.party[0],hp0=p.hp;
        for(let i=0;state.phase==="battle"&&i<800;i++){
          engine.step();
          if(p.hp>0&&p.hp<hp0&&p.hp/p.maxHp<=.35)break;
        }
        if(state.phase!=="battle"||p.hp<=0||p.hp>=hp0||p.hp/p.maxHp>.35)return null;
        if(state.selectedBagUid===dishUid)state.selectedBagUid=null;
        renderPartyTab();
        return {dishUid,hp:p.hp,qty:dish.qty,name:dish.baseDishName};
      },
    };
    window.engine=engine;
  });
  return {page,context};
}

async function attempt(page, seed, biome, ui, interpose) {
  const setup=await page.evaluate(([seed,biome])=>engine.openRun(seed,biome),[seed,biome]);
  if(!setup)return null;
  const quick=page.locator("#quick-feed-list > button").filter({hasText:setup.name}).first();
  if(ui==="party")await quick.click();
  const target=ui==="quick"?quick:page.locator("#party-grid > .party-card").first().locator(".p-name");
  const coords=await target.boundingBox();
  assert.ok(coords&&coords.width>0&&coords.height>0,"feed surface visible at desktop viewport");
  const x=coords.x+coords.width/2,y=coords.y+coords.height/2;
  await page.evaluate(([x,y])=>{window.heldPointer=document.elementFromPoint(x,y);},[x,y]);
  await page.mouse.move(x,y);
  await page.mouse.down();
  const crossing=await page.evaluate((interpose)=>{
    const party=state.party[0],prior=party.hp;
    const enemyKey=()=>state.enemies.map(e=>e.hp).join(",");
    if(interpose){
      const before=enemyKey();
      let moved=0;
      // Pulse game steps until the very next real hit. Keep surviving user input equivalent.
      do{engine.step();moved++;}while(state.phase==="battle"&&party.hp>0&&party.hp===prior&&before===enemyKey()&&moved<180);
      if(party.hp<=0||state.phase!=="battle"||(prior===party.hp&&before===enemyKey()))return null;
    }
    return {connected:heldPointer.isConnected, prior, hp:party.hp, hpLabel:el.partyGrid.querySelector(".p-hp-value")?.textContent||el.partyGrid.querySelector(".p-stats span").textContent};
  },interpose);
  await page.mouse.up();
  if(!crossing)return null;
  const outcome=await page.evaluate(({dishUid,ui})=>{
    const holder=state.party[0],qty=state.bag.find(i=>i.uid===dishUid)?.qty||0;
    const accepted=ui==="quick"?state.selectedBagUid===dishUid:qty<1;
    return {accepted,qty,fullness:holder.fullness,hp:holder.hp,next:engine.finish()};
  },{...setup,ui});
  return {setup,crossing,outcome};
}

async function run() {
  const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const browser=await chromium.launch(executablePath?{executablePath}:{});
  try {
    const b=await open(browser,stock),p=await open(browser,patch);
    for(const [biome,seed] of [["sporemire",3041712678],["abyssreef",2415085369]]){
      for(const ui of ["party","quick"]){
        const rows=[];
        for(const interpose of [false,true]){
          const old=await attempt(b.page,seed,biome,ui,interpose);
          const next=await attempt(p.page,seed,biome,ui,interpose);
          assert.ok(old&&next,"authored healing meal and nonlethal interposed hit");
          assert.deepEqual(old.setup,next.setup);
          assert.equal(old.crossing.hp,next.crossing.hp);
          assert.equal(next.crossing.hpLabel.startsWith("HP "+next.crossing.hp+"/"),true);
          if(!interpose)assert.deepEqual(old,next);
          else{
            assert.equal(old.crossing.connected,false);
            assert.equal(next.crossing.connected,true);
            assert.equal(old.outcome.accepted,false);
            assert.equal(next.outcome.accepted,true);
            if(ui==="quick"){
              assert.equal(next.outcome.qty,1);
              assert.equal(next.outcome.fullness,0);
              assert.equal(old.outcome.next.phase,next.outcome.next.phase);
            }else assert.equal(next.outcome.fullness,2);
          }
          rows.push({interpose,old,next});
        }
        console.log(JSON.stringify({biome,seed,ui,rows}));
      }
    }
    for(const biome of ["sporemire","abyssreef"]){
      const summary={biome,eligible:0,accepted:[0,0],clears:[0,0],example:null};
      for(let i=1;i<=count;i++){
        const seed=Math.imul(i,2654435761)>>>0;
        const old=await attempt(b.page,seed,biome,"party",true);
        const next=await attempt(p.page,seed,biome,"party",true);
        assert.equal(Boolean(old),Boolean(next));
        if(!old)continue;
        summary.eligible++;
        assert.deepEqual(old.setup,next.setup);
        assert.equal(old.crossing.hp,next.crossing.hp);
        for(const [j,row] of [old,next].entries()){
          summary.accepted[j]+=Number(row.outcome.accepted);
          summary.clears[j]+=Number(row.outcome.next.phase==="transition");
        }
        if(old.outcome.next.phase!==next.outcome.next.phase&&!summary.example)summary.example={seed,old,next};
      }
      console.log(JSON.stringify(summary));
    }
  }finally{await browser.close();}
}
run().catch(err=>{console.error(err);process.exitCode=1;});
