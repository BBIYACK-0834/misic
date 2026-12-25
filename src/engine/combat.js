// Real-Time Auto-Battle Combat, Probabalistic Drops, 10F Biome Shifts & Events

function spawnGroundDrop(ingId, x, y, isPrime = false) {
  sfx.play("drop");
  state.groundDrops.push({
    uid: state.uidCounter++,
    ingId,
    isPrime: !!isPrime,
    x,
    y: y - 20,
    vx: (Math.random() - 0.5) * 145,
    vy: -195 - Math.random() * 80,
    groundY: Math.min(298, Math.max(218, y + 16 + (Math.random() - 0.5) * 24)),
    collected: false,
    flyT: 0,
    age: 0,
  });
}

function collectDrop(drop) {
  if (drop.collected) return;
  drop.collected = true;
  drop.flyT = 0.01;
  sfx.play("pickup");
  const ing = INGREDIENTS[drop.ingId];
  const primePrefix = drop.isPrime ? "✨특상 " : "";
  state.floatTexts.push({
    x: drop.x,
    y: drop.y - 16,
    text: `+1 ${primePrefix}${ing.icon} ${ing.name}`,
    color: drop.isPrime ? "#e599f7" : "#ffd43b",
    life: 1.0,
  });
  addIngredientToBag(drop.ingId, !!drop.isPrime);
}

function spawnHitSparks(x, y, color, count = 6) {
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
    const spd = 75 + Math.random() * 115;
    state.hitSparks.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      color,
      size: 2.5 + Math.random() * 2.5,
      life: 0.35 + Math.random() * 0.15,
    });
  }
}

function getSubWaveCount(stageNum) {
  return stageNum % 10 === 0 ? 2 : 1;
}

function pickCandidateBiomes(count) {
  const recentSet = new Set(state.recentBiomes || []);
  let pool = Object.values(BIOMES).filter((b) => b.id !== state.biomeId && !recentSet.has(b.id));
  if (pool.length < count) {
    pool = Object.values(BIOMES).filter((b) => b.id !== state.biomeId);
  }
  return [...pool].sort(() => Math.random() - 0.5).slice(0, count);
}

function recordBiomeHistory(prevBiomeId) {
  if (!prevBiomeId) return;
  const next = state.recentBiomes.filter((id) => id !== prevBiomeId);
  next.push(prevBiomeId);
  if (next.length > 14) next.shift();
  state.recentBiomes = next;
}

function spawnEnemiesForSubWave(stageNum, subWave, isReinforcement = false) {
  const biome = BIOMES[state.biomeId] || BIOMES.saltflats;
  const scale =
    stageNum <= 3
      ? 0.65 + (stageNum - 1) * 0.14
      : (1 + (stageNum - 1) * 0.12) * Math.pow(1.012, Math.max(0, stageNum - 10));

  const isBossFloor = stageNum % 10 === 0;
  const isMajorBoss = stageNum % 50 === 0;

  if (isBossFloor && subWave === getSubWaveCount(stageNum)) {
    const milestone = MILESTONE_BOSSES[stageNum];
    const bossTpl = milestone || AREA_BOSS_BASE;
    const bossHp = milestone
      ? milestone.hp
      : Math.round(AREA_BOSS_BASE.hp * (0.45 + stageNum * 0.045));
    const bossAtk = milestone
      ? milestone.atk
      : Math.round(AREA_BOSS_BASE.atk * (0.55 + stageNum * 0.025));
    const bossName = milestone ? milestone.name : `🔥 [${stageNum}F 구역보스] ${biome.name.split(" ").pop()} 수호수`;

    const list = [
      {
        ...bossTpl,
        name: bossName,
        id: `boss-${stageNum}-${subWave}`,
        x: isReinforcement ? 1040 : 840,
        y: 240,
        hp: bossHp,
        maxHp: bossHp,
        atk: bossAtk,
        attackRange: bossTpl.rangeType === "melee" ? 96 : 330,
        moveSpeed: 95,
        atb: 55,
        swingT: 0,
        recoil: 0,
        hitFlash: 0,
        isWalking: false,
        walkPhase: 0,
        dropped: false,
      },
    ];
    const guardCount = isMajorBoss ? 4 : 2;
    for (let i = 0; i < guardCount; i++) {
      const tpl = biome.monsters[i % biome.monsters.length];
      const hp = Math.round(tpl.hp * scale * 1.15);
      list.push({
        ...tpl,
        id: `guard-${stageNum}-${i}`,
        name: `호위 ${tpl.name}`,
        x: (isReinforcement ? 1050 : 900) + (i % 2) * 55,
        y: 192 + i * 32,
        hp,
        maxHp: hp,
        atk: Math.round(tpl.atk * scale),
        attackRange: tpl.rangeType === "melee" ? 76 : 330,
        moveSpeed: tpl.rangeType === "melee" ? 120 : 102,
        atb: 45 + Math.random() * 20,
        swingT: 0,
        recoil: 0,
        hitFlash: 0,
        isWalking: false,
        walkPhase: i,
        dropped: false,
      });
    }
    return list;
  }

  const count = Math.min(6, 2 + Math.floor(stageNum / 6) + (subWave > 1 ? 1 : 0));
  const list = [];
  for (let i = 0; i < count; i++) {
    const tpl =
      i === 0
        ? biome.monsters[0]
        : i === 1 && biome.monsters.length > 1
        ? biome.monsters[1]
        : biome.monsters[Math.floor(Math.random() * biome.monsters.length)];
    const hp = Math.round(tpl.hp * scale);
    const baseX = isReinforcement
      ? 1010 + (i % 3) * 32
      : tpl.rangeType === "melee"
      ? 775 + (i % 3) * 42
      : 900 + (i % 2) * 40;
    const y = 190 + ((i * 37) % 102);
    list.push({
      ...tpl,
      id: `e-${stageNum}-${subWave}-${i}`,
      x: baseX,
      y,
      hp,
      maxHp: hp,
      atk: Math.round(tpl.atk * scale),
      attackRange: tpl.rangeType === "melee" ? 76 : 330,
      moveSpeed: tpl.rangeType === "melee" ? 122 : 104,
      atb: 45 + Math.random() * 25,
      swingT: 0,
      recoil: 0,
      hitFlash: 0,
      isWalking: false,
      walkPhase: Math.random() * 6,
      dropped: false,
    });
  }
  return list;
}

function rollShopCandidates() {
  const owned = state.party.map((p) => p.id);
  const avail = Object.values(HUNTER_POOL).filter((h) => !owned.includes(h.id));
  state.shopCandidates = [...avail].sort(() => Math.random() - 0.5).slice(0, 3).map((h) => h.id);
}

function startNewRun() {
  localStorage.removeItem(STORAGE_RUN_KEY);
  state.stage = 1;
  state.maxStages = state.mode === "classic" ? CLASSIC_MAX_FLOOR : 9999;
  state.gold = 15;
  state.fallenCount = 0;
  state.biomeTickClock = 0;
  state.cooksLeftThisStage = 1;
  state.freeRerollAvailable = getCourseFilledCount() >= 4;

  state.visitedEvents.clear();
  state.biomeTransitionDone.clear();
  state.recentBiomes = [];

  const allBiomes = Object.keys(BIOMES);
  state.biomeId = allBiomes[Math.floor(Math.random() * allBiomes.length)];

  state.party = [instantiateHunter("bardo", 1, 1, 20)];
  state.bag = [];
  state.groundDrops = [];
  state.projectiles = [];
  state.slashEffects = [];
  state.hitSparks = [];
  state.floatTexts = [];
  state.selectedBagUid = null;
  state.selectedHunterId = state.party[0].id;
  state.potUids = [null, null];

  rollShopCandidates();

  el.endModal.classList.add("hidden");
  el.eventModal.classList.add("hidden");
  el.biomeModal.classList.add("hidden");

  enterPrepStage(1);
}

function enterPrepStage(stageNum) {
  state.stage = stageNum;

  const isBiomeShift = stageNum > 1 && (stageNum - 1) % BIOME_SHIFT_INTERVAL === 0;
  if (isBiomeShift && !state.biomeTransitionDone.has(stageNum)) {
    state.biomeTransitionDone.add(stageNum);
    recordBiomeHistory(state.biomeId);
    if (state.party.some((p) => p.humanType === "marco")) {
      openBiomeChoiceModal(pickCandidateBiomes(2));
      return;
    } else {
      const nextB = pickCandidateBiomes(1)[0];
      state.biomeId = nextB.id;
      setLog(`🗺️ ${stageNum}F 도달! 새로운 대자연 [${nextB.name}](으)로 진입합니다!`);
    }
  }

  if (stageNum >= 3 && stageNum % 10 !== 0 && !state.visitedEvents.has(stageNum) && Math.random() < 0.22) {
    openSurvivalEvent(stageNum);
    return;
  }

  state.phase = "prep";
  state.subWave = 1;
  state.maxSubWaves = getSubWaveCount(stageNum);
  state.dropsThisStage = 0;
  state.cooksLeftThisStage = 1;
  state.freeRerollAvailable = getCourseFilledCount() >= 4;
  state.potUids = [null, null];
  state.party.forEach((p) => {
    p.fullness = 0;
    p.hitCount = 0;
    p.battleKills = 0;
    p.battleDefBonus = 0;
    p.shield = 0;
  });
  snapPartyToGrid();

  state.enemies = spawnEnemiesForSubWave(stageNum, 1, false);
  rollShopCandidates();

  const isBossFloor = stageNum % 10 === 0;
  el.prepMsg.textContent = isBossFloor
    ? `🔥 ${stageNum}F 보스 층! (2웨이브 증원) — 진형과 먹방을 정비하고 도전하세요!`
    : `🛠️ ${stageNum}F 준비! 진형·요리·영입을 세팅하고 전투를 시작하세요!`;
  el.btnStartBattle.disabled = false;
  el.btnStartBattle.textContent = "⚔️ 전투 시작!";

  saveRunState();
  updateHud();
  renderDeck();

  if (state.autoAdvance && !isBossFloor && !isBiomeShift && state.bag.length < MAX_BAG_SLOTS) {
    setTimeout(() => {
      if (state.phase === "prep" && state.autoAdvance) beginBattle();
    }, 350);
  }
}

function beginBattle() {
  if (state.phase !== "prep") return;
  state.phase = "battle";
  state.selectedHunterId = null;
  el.prepMsg.textContent = `⚔️ ${state.stage}F 실시간 자동전투 진행 중! 바닥 드랍 식재료를 클릭/마우스오버로 회수하세요.`;
  el.btnStartBattle.disabled = true;
  el.btnStartBattle.textContent = "⚔️ 전투 중...";

  snapPartyToGrid();
  state.battleStats = {};
  state.biomeTickClock = 0;
  const trait = getBiomeTrait();
  if (trait.battleStartGold) {
    state.gold += trait.battleStartGold;
    state.floatTexts.push({ x: 530, y: 120, text: `🌀 +${trait.battleStartGold}G`, color: "#ffe066", life: 1.1 });
  }
  const healMult = trait.healMult || 1;
  const hasAura = state.party.some((p) => hasPassive(p, "leg_aura") || hasPassive(p, "res_tycoon"));
  state.party.forEach((p) => {
    state.battleStats[p.id] = { dmg: 0, heal: 0 };
    if (hasAura && p.hp > 0) {
      const aHeal = Math.round(35 * healMult);
      p.hp = Math.min(p.maxHp, p.hp + aHeal);
      state.battleStats[p.id].heal += aHeal;
    }
    const feastStacks = getPassiveStacks(p, "aug_feast");
    if (feastStacks > 0 && p.hp > 0) {
      const fHeal = Math.max(8, Math.round(p.maxHp * 0.06 * feastStacks * healMult));
      p.hp = Math.min(p.maxHp, p.hp + fHeal);
      state.battleStats[p.id].heal += fHeal;
      state.floatTexts.push({ x: p.x, y: p.y - 52, text: `🍲+${fHeal}`, color: "#69db7c", life: 1.0 });
    }
    p.hitCount = 0;
    p.battleKills = 0;
    p.battleDefBonus = hasPassive(p, "leg_bulwark") ? 4 : 0;
    p.shield = hasPassive(p, "leg_bulwark") ? Math.round(p.maxHp * 0.15) : 0;
    p.ambushCharges = hasPassive(p, "res_phantom") ? 2 : hasPassive(p, "leg_ambush") || p.humanType === "jin" ? 1 : 0;
    p.atb = 65 + Math.random() * 15;
    p.isWalking = false;
  });

  updateHud();
  renderDpsMeter();
  renderFormationControls();
  setLog(`⚔️ ${state.stage}F 전투 개시!`);
}

function openBiomeChoiceModal(options) {
  state.phase = "biomeChoice";
  el.biomeChoiceCards.innerHTML = "";
  options.forEach((b) => {
    const card = document.createElement("div");
    card.className = "biome-choice-card";
    card.innerHTML = `
      <div class="bc-name">${b.name}</div>
      ${b.trait ? `<div class="bc-trait">${b.trait.label}: ${b.trait.desc}</div>` : ""}
      <div class="bc-desc">${b.desc}</div>
      <div class="bc-drops">${b.dropsText}</div>
      <div class="bc-btn">이 사냥터로 출발 ▶</div>
    `;
    card.addEventListener("click", () => {
      state.biomeId = b.id;
      el.biomeModal.classList.add("hidden");
      sfx.play("pickup");
      enterPrepStage(state.stage);
    });
    el.biomeChoiceCards.appendChild(card);
  });
  el.biomeModal.classList.remove("hidden");
  updateHud();
}

function openSurvivalEvent(stageNum) {
  state.phase = "event";
  state.visitedEvents.add(stageNum);
  const ev = SURVIVAL_EVENTS[Math.floor(Math.random() * SURVIVAL_EVENTS.length)];
  el.eventTag.textContent = ev.tag;
  el.eventIcon.textContent = ev.icon;
  el.eventTitle.textContent = ev.title;
  el.eventDesc.textContent = ev.desc;
  el.eventBagPreview.textContent =
    state.bag.length > 0
      ? `🎒 가방(${state.bag.length}/${MAX_BAG_SLOTS}): ${state.bag.map((b) => `${b.icon}${b.name}×${b.qty}`).join(" · ")}`
      : "🎒 가방이 비어 있습니다.";

  el.eventChoices.innerHTML = "";
  el.eventChoices.classList.remove("hidden");
  el.eventOutcome.classList.add("hidden");

  ev.choices.forEach((ch) => {
    const btn = document.createElement("button");
    btn.className = "event-choice-btn";
    btn.innerHTML = `<strong>${ch.title}</strong><span>${ch.sub}</span>`;
    btn.addEventListener("click", () => {
      const msg = ch.run();
      el.eventChoices.classList.add("hidden");
      el.eventOutcomeText.textContent = msg;
      el.eventOutcome.classList.remove("hidden");
      updateHud();
      renderDeck();
    });
    el.eventChoices.appendChild(btn);
  });

  el.eventModal.classList.remove("hidden");
  updateHud();
}

function findClosestTarget(attacker, targets) {
  return [...targets].sort((a, b) => Math.hypot(attacker.x - a.x, attacker.y - a.y) - Math.hypot(attacker.x - b.x, attacker.y - b.y))[0];
}

function pickPartyTarget(unit, aliveEnemies) {
  if (unit.targetMode === "backline") {
    const ranged = aliveEnemies.filter((e) => e.rangeType === "ranged");
    if (ranged.length > 0) return findClosestTarget(unit, ranged);
    return [...aliveEnemies].sort((a, b) => b.x - a.x)[0];
  }
  if (unit.targetMode === "weakest") {
    return [...aliveEnemies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  }
  return findClosestTarget(unit, aliveEnemies);
}

function pickEnemyTarget(enemy, aliveParty) {
  const taunters = aliveParty.filter((p) => p.targetMode === "taunt");
  if (taunters.length > 0 && (enemy.aiRole === "sniper" || enemy.aiRole === "viper")) {
    return findClosestTarget(enemy, taunters);
  }
  if (enemy.aiRole === "sniper") {
    return [...aliveParty].sort((a, b) => a.x - b.x)[0];
  }
  if (enemy.aiRole === "viper") {
    return [...aliveParty].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  }
  return findClosestTarget(enemy, aliveParty);
}

function moveUnitToward(unit, target, dt, allies) {
  const trait = getBiomeTrait();
  const moveMult = (trait.allMoveMult || 1) * (unit.rangeType === "melee" ? (trait.meleeMoveMult || 1) : 1);
  const dx = target.x - unit.x;
  const dy = target.y - unit.y;
  const dist = Math.hypot(dx, dy) || 1;
  const step = unit.moveSpeed * moveMult * state.speed * dt;
  unit.x += (dx / dist) * step;
  unit.y += (dy / dist) * step;

  allies.forEach((other) => {
    if (other.id === unit.id || other.hp <= 0) return;
    const od = Math.hypot(unit.x - other.x, unit.y - other.y);
    if (od > 0 && od < 32) unit.y += ((unit.y - other.y) / od) * 35 * dt;
  });

  unit.x = Math.max(45, Math.min(canvas.width - 45, unit.x));
  unit.y = Math.max(185, Math.min(295, unit.y));
  unit.isWalking = true;
  unit.walkPhase += dt * 13 * state.speed;
}

function stepCombat(dt) {
  const trait = getBiomeTrait();
  let aliveParty = state.party.filter((p) => p.hp > 0);
  let aliveEnemies = state.enemies.filter((e) => e.hp > 0);

  if (aliveParty.length === 0) {
    state.phase = "ended";
    showEndModal(false);
    return;
  }
  if (aliveEnemies.length === 0) {
    if (state.subWave < state.maxSubWaves) {
      state.subWave += 1;
      state.enemies = spawnEnemiesForSubWave(state.stage, state.subWave, true);
      sfx.play("drop");
      state.floatTexts.push({ x: 530, y: 110, text: `⚠️ 증원 출현! WAVE ${state.subWave}/${state.maxSubWaves}`, color: "#ff922b", life: 1.25 });
      setLog(`⚠️ 몬스터 증원! (${state.stage}F — WAVE ${state.subWave}/${state.maxSubWaves})`);
      updateHud();
      return;
    }
    state.party.forEach((p) => (p.isWalking = false));
    onBattleVictory();
    return;
  }

  // Regional environmental hazards (Magma heat / Sulfur poison)
  if (trait.hazardInterval) {
    state.biomeTickClock += dt * state.speed;
    if (state.biomeTickClock >= trait.hazardInterval) {
      state.biomeTickClock = 0;
      const isPoison = trait.hazardKind === "poison";
      const hIcon = isPoison ? "☣️" : "🔥";
      const hCol = isPoison ? "#94d82d" : "#ff6b6b";
      aliveParty.forEach((p) => {
        if (isPoison && hasPassive(p, "antibody")) {
          state.floatTexts.push({ x: p.x, y: p.y - 46, text: "🧬독면역", color: "#69db7c", life: 0.8 });
          return;
        }
        const hd = Math.max(2, Math.round(p.maxHp * trait.hazardPct));
        p.hp = Math.max(0, p.hp - hd);
        p.hitFlash = 0.7;
        state.floatTexts.push({ x: p.x, y: p.y - 46, text: `${hIcon}-${hd}`, color: hCol, life: 0.85 });
      });
      aliveEnemies.forEach((e) => {
        const hd = Math.max(2, Math.round(e.maxHp * trait.hazardPct));
        e.hp = Math.max(0, e.hp - hd);
        e.hitFlash = 0.7;
        state.floatTexts.push({ x: e.x, y: e.y - 46, text: `${hIcon}-${hd}`, color: hCol, life: 0.85 });
        checkMonsterDeath(e);
      });
      aliveParty = state.party.filter((p) => p.hp > 0);
      aliveEnemies = state.enemies.filter((e) => e.hp > 0);
      renderPartyTab();
      if (aliveParty.length === 0) {
        state.phase = "ended";
        showEndModal(false);
        return;
      }
      if (aliveEnemies.length === 0) return;
    }
  }

  const rate = 56 * state.speed * dt;
  const globalSpdMult = trait.allSpdMult || 1;

  for (const p of aliveParty) {
    const target = pickPartyTarget(p, aliveEnemies);
    if (!target) continue;

    let healingAlly = false;
    if (p.humanType === "serin") {
      const hurt = [...aliveParty].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (hurt && hurt.hp / hurt.maxHp < 0.72) healingAlly = true;
    } else if (p.humanType === "claire") {
      if (aliveParty.some((a) => a.hp / a.maxHp < 0.80)) healingAlly = true;
    }

    const effRange = p.attackRange + (p.rangeType === "ranged" ? (trait.rangedRangeBonus || 0) : 0);
    const dist = Math.hypot(target.x - p.x, target.y - p.y);
    if (!healingAlly && dist > effRange) {
      moveUnitToward(p, target, dt, aliveParty);
      p.atb = Math.min(92, p.atb + rate * 0.5);
    } else {
      p.isWalking = false;
      const swift = hasPassive(p, "leg_swift") ? 1.25 : 1;
      const stormSpd = hasPassive(p, "res_storm") ? 1.35 : 1;
      const hasteStacks = getPassiveStacks(p, "aug_haste");
      const hasteMult = hasteStacks > 0 ? 1 + Math.min(5, p.hitCount || 0) * 0.03 * hasteStacks : 1;
      const rangedSpd = p.rangeType === "ranged" ? (trait.rangedSpdMult || 1) : 1;
      const slow = p.upsetStomach ? 0.72 : 1;
      p.atb += rate * p.spd * swift * stormSpd * hasteMult * globalSpdMult * rangedSpd * slow;
      if (p.atb >= 100) {
        p.atb = 0;
        partyAct(p);
      }
    }
  }

  const remParty = state.party.filter((p) => p.hp > 0);
  const remEnemies = state.enemies.filter((e) => e.hp > 0);
  if (remEnemies.length === 0 || remParty.length === 0) return;

  for (const e of remEnemies) {
    const target = pickEnemyTarget(e, remParty);
    if (!target) continue;
    const dist = Math.hypot(target.x - e.x, target.y - e.y);
    if (dist > e.attackRange) {
      moveUnitToward(e, target, dt, remEnemies);
      e.atb = Math.min(92, e.atb + rate * 0.5);
    } else {
      e.isWalking = false;
      e.atb += rate * e.spd * globalSpdMult;
      if (e.atb >= 100) {
        e.atb = 0;
        enemyAct(e);
      }
    }
  }
}

function checkMonsterDeath(monster) {
  if (monster.hp <= 0 && !monster.dropped) {
    monster.dropped = true;
    const dt = monster.dropTable || { none: 0.4, common: "aged_loin", commonP: 0.5, rare: "salt_scallop", rareP: 0.1 };
    const aliveLeft = state.enemies.filter((e) => e.hp > 0).length;
    const isLastOfStage = state.subWave >= state.maxSubWaves && aliveLeft === 0;

    const primeBonus = dt.rarePrime ? (getBiomeTrait().primeBonus || 0) : 0;
    const effRareP = Math.min(0.45, dt.rareP + primeBonus);
    const r = Math.random();
    if (r < effRareP) {
      state.dropsThisStage += 1;
      spawnGroundDrop(dt.rare, monster.x, monster.y, !!dt.rarePrime);
      state.floatTexts.push({
        x: monster.x,
        y: monster.y - 38,
        text: dt.rarePrime ? "✨ 특상 희귀 드랍!" : "✨ 희귀 드랍!",
        color: "#da77f2",
        life: 1.1,
      });
    } else if (r < effRareP + dt.commonP) {
      state.dropsThisStage += 1;
      spawnGroundDrop(dt.common, monster.x, monster.y, false);
    } else if (isLastOfStage && state.dropsThisStage === 0) {
      state.dropsThisStage += 1;
      spawnGroundDrop(dt.common, monster.x, monster.y, false);
    } else {
      state.floatTexts.push({ x: monster.x, y: monster.y - 26, text: "드랍 없음", color: "#868e96", life: 0.7 });
    }
  }
}

function triggerAttackVisual(attacker, target, isParty, color, projColor, isHeavy = false) {
  if (attacker.rangeType === "melee") {
    sfx.play("slash");
    attacker.swingT = 1;
    state.slashEffects.push({ x: target.x + (isParty ? -12 : 12), y: target.y - 6, dir: isParty ? 1 : -1, color, life: 1 });
    spawnHitSparks(target.x, target.y - 10, color, isHeavy ? 10 : 5);
  } else {
    sfx.play("shoot");
    attacker.recoil = 1;
    state.projectiles.push({ x: attacker.x + (isParty ? 22 : -22), y: attacker.y - 16, tx: target.x, ty: target.y - 14, color: projColor || color, t: 0 });
    spawnHitSparks(target.x, target.y - 12, projColor || color, isHeavy ? 8 : 4);
  }
  if (isHeavy) state.shake = Math.max(state.shake, 7);
}

function partyAct(unit) {
  const trait = getBiomeTrait();
  const aliveEnemies = state.enemies.filter((e) => e.hp > 0);
  const aliveParty = state.party.filter((p) => p.hp > 0);
  if (aliveEnemies.length === 0) return;

  if (unit.humanType === "serin") {
    const hurt = [...aliveParty].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt && hurt.hp / hurt.maxHp < 0.72) {
      const heal = Math.round(unit.atk * 1.7 * (trait.healMult || 1));
      hurt.hp = Math.min(hurt.maxHp, hurt.hp + heal);
      if (state.battleStats[unit.id]) state.battleStats[unit.id].heal += heal;
      sfx.play("pickup");
      unit.recoil = 1;
      state.projectiles.push({ x: unit.x, y: unit.y - 20, tx: hurt.x, ty: hurt.y - 20, color: "#51cf66", t: 0 });
      state.floatTexts.push({ x: hurt.x, y: hurt.y - 50, text: `+${heal}`, color: "#51cf66", life: 0.9 });
      renderPartyTab();
      renderDpsMeter();
      return;
    }
  } else if (unit.humanType === "claire") {
    if (aliveParty.some((a) => a.hp / a.maxHp < 0.80)) {
      const eachHeal = Math.max(8, Math.round(unit.atk * 0.9 * (trait.healMult || 1)));
      let totalHeal = 0;
      aliveParty.forEach((a) => {
        const before = a.hp;
        a.hp = Math.min(a.maxHp, a.hp + eachHeal);
        totalHeal += a.hp - before;
        state.floatTexts.push({ x: a.x, y: a.y - 48, text: `🌿+${eachHeal}`, color: "#a9e34b", life: 0.9 });
      });
      if (state.battleStats[unit.id]) state.battleStats[unit.id].heal += Math.max(eachHeal, totalHeal);
      sfx.play("pickup");
      unit.recoil = 1;
      renderPartyTab();
      renderDpsMeter();
      return;
    }
  }

  unit.hitCount = (unit.hitCount || 0) + 1;
  const target = pickPartyTarget(unit, aliveEnemies);

  let effAtk = unit.atk;
  if (unit.humanType === "dante" && (unit.battleKills || 0) > 0) {
    effAtk = Math.round(effAtk * (1 + 0.12 * unit.battleKills));
  }
  if ((hasPassive(unit, "leg_frenzy") || hasPassive(unit, "res_warlord")) && (unit.battleKills || 0) > 0) {
    const kRate = hasPassive(unit, "res_warlord") ? 0.15 : 0.10;
    effAtk = Math.round(effAtk * (1 + kRate * unit.battleKills));
  }
  if (state.party.some((p) => p.humanType === "oscar" && p.hp > 0)) {
    const goldBonus = Math.min(0.30, Math.floor(state.gold / 50) * 0.03);
    if (goldBonus > 0) effAtk = Math.round(effAtk * (1 + goldBonus));
  }
  const pressureStacks = getPassiveStacks(unit, "aug_pressure");
  if (pressureStacks > 0 && unit.hp / unit.maxHp >= 0.8) {
    effAtk = Math.round(effAtk * (1 + 0.12 * pressureStacks));
  }
  const fermentStacks = getPassiveStacks(unit, "aug_ferment");
  if (fermentStacks > 0 && hasPassive(unit, "antibody")) {
    effAtk = Math.round(effAtk * (1 + 0.1 * fermentStacks));
  }
  effAtk = Math.round(
    effAtk *
      (trait.allAtkMult || 1) *
      (trait.partyAtkMult || 1) *
      (unit.passives && unit.passives.length > 0 ? (trait.passiveAtkMult || 1) : 1) *
      (hasPassive(unit, "antibody") ? (trait.antibodyAtkMult || 1) : 1)
  );

  if (unit.humanType === "gael") {
    target.def = Math.max(0, target.def - 2);
  }

  let effEnemyDef = Math.max(
    0,
    target.def + (trait.allDefDelta || 0) + (trait.enemyDefDelta || 0) + (target.rangeType === "melee" ? (trait.meleeDefDelta || 0) : 0)
  );
  if (hasPassive(unit, "res_titan")) effEnemyDef = 0;
  else if (hasPassive(unit, "leg_shatter")) effEnemyDef = Math.floor(effEnemyDef * 0.5);

  let dmg = Math.max(4, effAtk - effEnemyDef + Math.floor(Math.random() * 5 - 2));
  if (hasPassive(unit, "res_titan")) {
    dmg += Math.round((target.def || 0) * 1.8);
  }
  const execStacks = getPassiveStacks(unit, "aug_execute");
  if (execStacks > 0 && target.hp / target.maxHp <= 0.4) {
    dmg = Math.round(dmg * (1 + 0.18 * execStacks));
  }
  if (target.rangeType === "ranged") {
    if (hasPassive(unit, "res_phantom")) dmg = Math.round(dmg * 1.55);
    else if (unit.humanType === "yuna" || hasPassive(unit, "leg_snipe")) dmg = Math.round(dmg * 1.32);
  }
  let prefix = "";

  let critChance = (unit.crit || 0.05) + (trait.partyCrit || 0) + (unit.rangeType === "ranged" ? (trait.rangedCrit || 0) : 0);
  if (hasPassive(unit, "leg_crit")) critChance += 0.18;
  if (hasPassive(unit, "res_storm")) critChance += 0.25;

  let isCrit = false;
  let ambushCrit = false;
  if ((unit.ambushCharges || 0) > 0) {
    unit.ambushCharges -= 1;
    isCrit = true;
    ambushCrit = true;
  } else if (Math.random() < Math.min(0.9, critChance)) {
    isCrit = true;
  }
  if (isCrit) {
    const baseCMult = ambushCrit ? 2.5 : hasPassive(unit, "res_storm") ? 2.4 : 1.8;
    const critMult = baseCMult + (trait.critMultBonus || 0);
    dmg = Math.round(dmg * critMult);
    const pierceStacks = getPassiveStacks(unit, "aug_pierce");
    if (pierceStacks > 0) dmg += 6 * pierceStacks;
    prefix = ambushCrit ? "🌑" : hasPassive(unit, "res_storm") ? "⚡" : "💥";
  }

  if (hasPassive(unit, "res_nova")) {
    dmg += 24;
    prefix = prefix || "🌋";
  } else if (hasPassive(unit, "leg_burn")) {
    dmg += 12;
  }
  if (hasPassive(unit, "res_alchemist")) {
    const pctVal = Math.max(5, Math.round(target.maxHp * 0.05));
    dmg += pctVal;
    unit.hp = Math.min(unit.maxHp, unit.hp + pctVal);
    if (state.battleStats[unit.id]) state.battleStats[unit.id].heal += pctVal;
    prefix = prefix || "🧪";
  } else if (hasPassive(unit, "leg_venom")) {
    dmg += Math.max(4, Math.round(target.maxHp * 0.03));
    prefix = prefix || "🧪";
  }
  dmg = Math.max(2, Math.round(dmg * (unit.rangeType === "ranged" ? (trait.rangedDmgMult || 1) : 1) * (trait.allDmgTakenMult || 1)));

  target.hp = Math.max(0, target.hp - dmg);
  target.hitFlash = 1;
  if (state.battleStats[unit.id]) state.battleStats[unit.id].dmg += dmg;
  triggerAttackVisual(unit, target, true, isCrit ? "#ff922b" : "#ffd43b", unit.humanType === "kain" ? "#ff6b6b" : "#74c0fc", isCrit);
  state.floatTexts.push({ x: target.x, y: target.y - 52, text: `${prefix}-${dmg}`, color: isCrit ? "#ff922b" : "#ffd43b", life: 0.9 });

  const shockStacks = getPassiveStacks(unit, "aug_shock");
  if (shockStacks > 0 && unit.hitCount % 4 === 0) {
    const shockVal = Math.max(6, Math.round(unit.maxHp * 0.04 * shockStacks));
    unit.hp = Math.min(unit.maxHp, unit.hp + shockVal);
    if (state.battleStats[unit.id]) state.battleStats[unit.id].heal += shockVal;
    aliveEnemies.forEach((o) => {
      o.hp = Math.max(0, o.hp - shockVal);
      o.hitFlash = 1;
      if (state.battleStats[unit.id]) state.battleStats[unit.id].dmg += shockVal;
      state.floatTexts.push({ x: o.x, y: o.y - 62, text: `⚡-${shockVal}`, color: "#74c0fc", life: 0.9 });
      checkMonsterDeath(o);
    });
    state.floatTexts.push({ x: unit.x, y: unit.y - 54, text: `🛡️+${shockVal}`, color: "#74c0fc", life: 0.9 });
  }

  if (target.hp <= 0) {
    unit.battleKills = (unit.battleKills || 0) + 1;
    if (hasPassive(unit, "res_warlord")) {
      state.gold += 10;
      unit.hp = Math.min(unit.maxHp, unit.hp + 20);
      state.floatTexts.push({ x: target.x, y: target.y - 70, text: "👑약탈 +10G!", color: "#ffe066", life: 0.9 });
      updateHud();
    } else if (hasPassive(unit, "leg_frenzy")) {
      unit.hp = Math.min(unit.maxHp, unit.hp + 15);
    }
    if (hasPassive(unit, "res_tycoon")) {
      state.gold += 8;
      state.party.forEach((p) => { if (p.hp > 0) p.hp = Math.min(p.maxHp, p.hp + 15); });
      state.floatTexts.push({ x: target.x, y: target.y - 70, text: "👑+8G & 힐!", color: "#ffe066", life: 0.9 });
      updateHud();
    } else if (hasPassive(unit, "leg_gold")) {
      state.gold += 4;
      state.floatTexts.push({ x: target.x, y: target.y - 70, text: "+4G", color: "#ffe066", life: 0.85 });
      updateHud();
    }
  }
  checkMonsterDeath(target);

  if (unit.humanType === "bram" && aliveEnemies.length > 1) {
    const second = findClosestTarget(unit, aliveEnemies.filter((e) => e.id !== target.id));
    if (second) {
      const sdmg = Math.max(4, Math.round(dmg * 0.75));
      second.hp = Math.max(0, second.hp - sdmg);
      second.hitFlash = 1;
      if (state.battleStats[unit.id]) state.battleStats[unit.id].dmg += sdmg;
      state.slashEffects.push({ x: second.x - 8, y: second.y - 6, dir: 1, color: "#fcc419", life: 1 });
      spawnHitSparks(second.x, second.y - 10, "#fcc419", 5);
      state.floatTexts.push({ x: second.x, y: second.y - 48, text: `💥-${sdmg}`, color: "#fcc419", life: 0.9 });
      checkMonsterDeath(second);
    }
  }

  const splashStacks = getPassiveStacks(unit, "aug_splash");
  if ((hasPassive(unit, "res_nova") || splashStacks > 0) && aliveEnemies.length > 1) {
    const ratio = hasPassive(unit, "res_nova") ? 0.75 : Math.min(0.65, 0.12 * splashStacks);
    const aoeDmg = Math.max(3, Math.round(dmg * ratio));
    aliveEnemies.filter((e) => e.id !== target.id).forEach((o) => {
      o.hp = Math.max(0, o.hp - aoeDmg);
      o.hitFlash = 1;
      if (state.battleStats[unit.id]) state.battleStats[unit.id].dmg += aoeDmg;
      state.floatTexts.push({ x: o.x, y: o.y - 48, text: `✨-${aoeDmg}`, color: "#a5d8ff", life: 0.85 });
      checkMonsterDeath(o);
    });
  }

  if (hasPassive(unit, "leg_regen")) {
    unit.hp = Math.min(unit.maxHp, unit.hp + 6);
    if (state.battleStats[unit.id]) state.battleStats[unit.id].heal += 6;
  }
  if (fermentStacks > 0) {
    const vamp = Math.max(2, Math.round(dmg * Math.min(0.45, 0.08 * fermentStacks)));
    unit.hp = Math.min(unit.maxHp, unit.hp + vamp);
    if (state.battleStats[unit.id]) state.battleStats[unit.id].heal += vamp;
  }

  renderPartyTab();
  renderDpsMeter();
}

function enemyAct(enemy) {
  const trait = getBiomeTrait();
  const aliveParty = state.party.filter((p) => p.hp > 0);
  if (aliveParty.length === 0) return;

  const target = pickEnemyTarget(enemy, aliveParty);
  const effEnemyAtk = Math.round(enemy.atk * (trait.allAtkMult || 1));
  let effDef = Math.max(0, target.def + (target.battleDefBonus || 0) + (trait.allDefDelta || 0) + (target.rangeType === "melee" ? (trait.meleeDefDelta || 0) : 0));
  if (enemy.aiRole === "breaker" && target.gridCol === 1) {
    effDef = Math.floor(effDef * 0.65);
  }
  let dmg = Math.max(3, effEnemyAtk - effDef + Math.floor(Math.random() * 4 - 2));
  const fortifyStacks = getPassiveStacks(target, "aug_fortify");
  if (fortifyStacks > 0) dmg = Math.max(2, dmg - 2 * fortifyStacks);
  if (hasPassive(target, "res_fortress")) dmg = Math.max(2, Math.round(dmg * 0.65));
  else if (hasPassive(target, "leg_armor")) dmg = Math.max(2, Math.round(dmg * 0.75));
  dmg = Math.max(
    2,
    Math.round(
      dmg *
        (enemy.rangeType === "ranged" ? (trait.rangedDmgMult || 1) : 1) *
        (trait.allDmgTakenMult || 1) *
        (target.gridCol === 1 ? (trait.frontDmgMult || 1) : 1)
    )
  );

  let hpLoss = dmg;
  if ((target.shield || 0) > 0) {
    const blocked = Math.min(target.shield, hpLoss);
    target.shield -= blocked;
    hpLoss -= blocked;
  }
  target.hp = Math.max(0, target.hp - hpLoss);
  target.hitFlash = 1;

  if (target.hp > 0 && hasPassive(target, "leg_mend") && Math.random() < 0.25) {
    const mend = Math.max(6, Math.round(target.maxHp * 0.08));
    target.hp = Math.min(target.maxHp, target.hp + mend);
    if (state.battleStats[target.id]) state.battleStats[target.id].heal += mend;
    state.floatTexts.push({ x: target.x, y: target.y - 64, text: `🩹+${mend}`, color: "#a9e34b", life: 0.85 });
  }

  if (hasPassive(target, "res_fortress") && enemy.hp > 0) {
    const fRef = Math.max(10, Math.round(target.def * 2.8));
    enemy.hp = Math.max(0, enemy.hp - fRef);
    enemy.hitFlash = 1;
    if (state.battleStats[target.id]) state.battleStats[target.id].dmg += fRef;
    state.floatTexts.push({ x: enemy.x, y: enemy.y - 50, text: `🛡️-${fRef}`, color: "#ffd43b", life: 0.9 });
    checkMonsterDeath(enemy);
  }

  const fgStacks = getPassiveStacks(target, "aug_frostguard");
  if (fgStacks > 0 && enemy.hp > 0) {
    const fgDmg = Math.max(3, Math.round(target.def * 0.6 * fgStacks));
    enemy.hp = Math.max(0, enemy.hp - fgDmg);
    enemy.hitFlash = 1;
    if (state.battleStats[target.id]) state.battleStats[target.id].dmg += fgDmg;
    state.floatTexts.push({ x: enemy.x, y: enemy.y - 44, text: `❄️-${fgDmg}`, color: "#74c0fc", life: 0.85 });
    checkMonsterDeath(enemy);
  }

  const pColor = enemy.sprite === "beetle" || enemy.sprite === "ashcicada" ? "#ff6b6b" : enemy.sprite === "miretoad" ? "#82c91e" : "#74c0fc";
  triggerAttackVisual(enemy, target, false, "#ff6b6b", pColor, !!enemy.isBoss);
  if (enemy.isBoss) state.shake = 11;

  state.floatTexts.push({ x: target.x, y: target.y - 50, text: `-${dmg}`, color: "#ff6b6b", life: 0.9 });
  renderPartyTab();
}

function onBattleVictory() {
  if (state.mode === "classic" && state.stage >= CLASSIC_MAX_FLOOR) {
    state.phase = "ended";
    state.discoveredDishes.add("결정수 보석육");
    localStorage.setItem(STORAGE_CODEX_KEY, JSON.stringify([...state.discoveredDishes]));
    sfx.play("cook");
    showEndModal(true);
    return;
  }

  const trait = getBiomeTrait();
  const greedBonus = state.party.reduce((acc, p) => (p.hp > 0 && hasPassive(p, "leg_greed") ? acc + 6 : acc), 0);
  const clearGold = Math.round((6 + Math.floor(state.stage / 4)) * getFloorTierMult() * (trait.goldMult || 1)) + greedBonus;
  state.gold += clearGold;

  if (state.party.some((p) => p.humanType === "luna" && p.hp > 0)) {
    const biome = BIOMES[state.biomeId] || BIOMES.saltflats;
    const m = biome.monsters[Math.floor(Math.random() * biome.monsters.length)];
    spawnGroundDrop(m.dropTable.common, 620, 235);
  }

  const isBossClear = state.stage % 10 === 0;
  state.phase = "transition";
  setTimeout(() => {
    state.groundDrops.forEach((d) => {
      if (!d.collected) collectDrop(d);
    });
    const fallen = state.party.filter((p) => p.hp <= 0);
    let memorialCount = 0;
    if (fallen.length > 0) {
      state.fallenCount += fallen.length;
      fallen.forEach((f) => {
        if (createMemorialCrystal(f)) memorialCount += 1;
      });
      state.party = state.party.filter((p) => p.hp > 0);
      if (state.selectedHunterId && !state.party.some((p) => p.id === state.selectedHunterId)) {
        state.selectedHunterId = state.party[0]?.id || null;
      }
    }
    if (state.party.length === 0) {
      state.phase = "ended";
      showEndModal(false);
      return;
    }

    decayIngredientFreshness();
    state.party.forEach((p) => {
      p.upsetStomach = false;
      if (isBossClear) p.hp = p.maxHp;
    });
    const memNote = memorialCount > 0 ? ` (💎 유품 결정 ${memorialCount}개 생성)` : "";
    const fallenNote = fallen.length > 0 ? ` · 💀 영구 이탈: [${fallen.map((f) => f.name.split(" ").pop()).join(", ")}]${memNote}` : "";
    if (isBossClear) {
      sfx.play("cook");
      setLog(`🏆 ${state.stage}F 보스 격파! (+${clearGold}G) 생존자 HP 100% 완치!${fallenNote}`);
    } else {
      setLog(`🎉 ${state.stage}F 승리! (+${clearGold}G)${fallenNote}`);
    }
    enterPrepStage(state.stage + 1);
  }, 750);
}
