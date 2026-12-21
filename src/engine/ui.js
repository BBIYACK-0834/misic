// Command Deck UI, Formation Controls, Economy, Cooking, Inheritance & Boot

function switchTab(target) {
  state.activeTab = target;
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === target));
  document.querySelectorAll(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
  renderDeck();
}

function selectFormationCell(c, r) {
  if (state.phase !== "prep") return;
  const clickedOccupant = state.party.find((p) => p.gridCol === c && p.gridRow === r);
  if (clickedOccupant) {
    if (state.selectedHunterId && state.selectedHunterId !== clickedOccupant.id) {
      const sel = state.party.find((p) => p.id === state.selectedHunterId);
      if (sel) {
        const tc = sel.gridCol;
        const tr = sel.gridRow;
        sel.gridCol = clickedOccupant.gridCol;
        sel.gridRow = clickedOccupant.gridRow;
        clickedOccupant.gridCol = tc;
        clickedOccupant.gridRow = tr;
        snapPartyToGrid();
        sfx.play("pickup");
        state.selectedHunterId = null;
        saveRunState();
        renderFormationControls();
        return;
      }
    }
    state.selectedHunterId = clickedOccupant.id;
    sfx.play("drop");
    renderFormationControls();
    return;
  }
  if (state.selectedHunterId) {
    const sel = state.party.find((p) => p.id === state.selectedHunterId);
    if (sel) {
      sel.gridCol = c;
      sel.gridRow = r;
      snapPartyToGrid();
      sfx.play("pickup");
      saveRunState();
      renderFormationControls();
      setLog(`📍 ${sel.name}을(를) ${c === 1 ? "전열" : "후열"}로 이동했습니다!`);
    }
  }
}

function handleCanvasClick(evt) {
  const rect = canvas.getBoundingClientRect();
  const mx = ((evt.clientX - rect.left) / rect.width) * canvas.width;
  const my = ((evt.clientY - rect.top) / rect.height) * canvas.height;

  if (state.phase === "prep") {
    for (let c = 0; c < GRID_COLS.length; c++) {
      for (let r = 0; r < GRID_ROWS.length; r++) {
        const pos = cellToPos(c, r);
        if (Math.abs(mx - pos.x) <= 46 && Math.abs(my - pos.y) <= 22) {
          selectFormationCell(c, r);
          return;
        }
      }
    }
  }
}

function checkCanvasPickup(evt) {
  const rect = canvas.getBoundingClientRect();
  const mx = ((evt.clientX - rect.left) / rect.width) * canvas.width;
  const my = ((evt.clientY - rect.top) / rect.height) * canvas.height;
  state.groundDrops.forEach((d) => {
    if (!d.collected && Math.hypot(mx - d.x, my - d.y) < 38) collectDrop(d);
  });
}

canvas.addEventListener("mousemove", checkCanvasPickup);
canvas.addEventListener("click", (evt) => {
  checkCanvasPickup(evt);
  handleCanvasClick(evt);
});

// Tag-Based Cooking + Ferment Peak + Quality Tiers!
function getRecipeResult(a, b) {
  if (!a || !b) return null;
  const tags = [a.cat, b.cat].sort();
  const found = TAG_RECIPES.find((r) => {
    const s = [...r.pair].sort();
    return s[0] === tags[0] && s[1] === tags[1];
  });
  if (found) return found;

  const hp = Math.max(12, Math.round(((a.hp || 0) + (b.hp || 0)) * 0.9));
  const atk = Math.max(3, Math.round(((a.atk || 0) + (b.atk || 0)) * 0.9));
  const def = Math.max(1, (a.def || 0) + (b.def || 0));
  return {
    name: GENERIC_STEW_NAME,
    icon: "🍲",
    hp,
    atk,
    def,
    spdDelta: 0,
    critDelta: 0,
    healPct: 0.25,
    shelfLife: 3,
    preserveType: "warm",
    basePrice: 34,
    augment: null,
    desc: `🍲 중기 응급 회복(⏳3 · 포만2): 먹은 헌터 HP 25% 회복 · 최대HP +${hp}, 공격 +${atk}, 방어 +${def}`,
  };
}

function getFreshnessQuality(a, b) {
  const scoreA = isFermentPeak(a) ? 4 : a.freshness;
  const scoreB = isFermentPeak(b) ? 4 : b.freshness;
  const avg = (scoreA + scoreB) / 2 + (getBiomeTrait().cookQualityBonus || 0);
  if (avg >= 3) return { mult: 1.25, label: "★★★" };
  if (avg >= 2) return { mult: 1.0, label: "★★" };
  return { mult: 0.8, label: "★" };
}

function addToPot(uid) {
  if (state.cooksLeftThisStage <= 0) return;
  const item = state.bag.find((x) => x.uid === uid);
  if (!item || item.isDish || item.isSpoiled) return;
  const used = state.potUids.filter((u) => u === uid).length;
  if (used >= item.qty) {
    const idx = state.potUids.lastIndexOf(uid);
    if (idx !== -1) state.potUids[idx] = null;
  } else if (state.potUids[0] === null) state.potUids[0] = uid;
  else if (state.potUids[1] === null) state.potUids[1] = uid;
  else state.potUids[1] = uid;
  renderCookTab();
}

function cookNow() {
  if (state.cooksLeftThisStage <= 0) return;
  const [u0, u1] = state.potUids;
  if (!u0 || !u1) return;
  const a = state.bag.find((x) => x.uid === u0);
  const b = state.bag.find((x) => x.uid === u1);
  if (!a || !b) return;
  if (u0 === u1 && a.qty < 2) return;

  const recipe = getRecipeResult(a, b);
  const q = getFreshnessQuality(a, b);
  const tierMult = (a.tierLv || 1) + (b.tierLv || 1) > 2 ? 1 + ((a.tierLv || 1) + (b.tierLv || 1) - 2) * 0.18 : 1;

  consumeOneFromStack(u0);
  consumeOneFromStack(u1);

  state.cooksLeftThisStage -= 1;
  state.discoveredDishes.add(recipe.name);
  localStorage.setItem(STORAGE_CODEX_KEY, JSON.stringify([...state.discoveredDishes]));

  const dishUid = addDishToBag(recipe, q.mult, q.label, tierMult);
  state.potUids = [null, null];
  state.selectedBagUid = dishUid;
  sfx.play("cook");
  saveRunState();
  setLog(`🍳 [${q.label} ${recipe.name}] 완성! 먹이면 증강이 중첩됩니다.`);
  renderDeck();
}

function sellItem(uid) {
  const item = state.bag.find((x) => x.uid === uid);
  if (!item || item.isSpoiled) return;
  const price = getSellPrice(item);
  consumeOneFromStack(uid);
  state.gold += price;
  if (!state.bag.some((x) => x.uid === state.selectedBagUid)) {
    state.selectedBagUid = state.bag.length ? state.bag[0].uid : null;
  }
  sfx.play("coin");
  saveRunState();
  updateHud();
  renderDeck();
  setLog(`💰 [${item.icon} ${item.name}]을(를) ${price}G에 판매했습니다!`);
}

function feedMember(memberId, foodUid = state.selectedBagUid) {
  if (!foodUid) return;
  const food = state.bag.find((x) => x.uid === foodUid);
  if (!food) return;
  const member = state.party.find((p) => p.id === memberId);
  if (!member) return;

  if (member.hp <= 0) {
    sfx.play("rot");
    setLog(`💀 쓰러진 ${member.name}에게는 음식을 먹일 수 없습니다! (전투 종료 시 영구 이탈)`);
    return;
  }

  const costFullness = food.isDish ? 2 : 1;
  if (member.fullness + costFullness > MAX_FULLNESS) {
    sfx.play("rot");
    setLog(`🫄 ${member.name}의 위장이 가득 찼습니다! (포만감 ${member.fullness}/${MAX_FULLNESS})`);
    return;
  }

  member.fullness += costFullness;

  if (food.isSpoiled) {
    consumeOneFromStack(foodUid);
    member.eaten += 1;
    if (hasPassive(member, "antibody") || Math.random() < 0.4) {
      member.maxHp += 28;
      member.def += 4;
      if (!hasPassive(member, "antibody")) member.passives.push({ id: "antibody", label: "🧬 독항체" });
      sfx.play("cook");
      state.floatTexts.push({ x: member.x, y: member.y - 54, text: "🧬 항체 각성!", color: "#69db7c", life: 1.2 });
      setLog(`🧬 ${member.name}이(가) 상한 음식을 이겨내고 [독항체] 각성! (최대HP+28, DEF+4)`);
    } else {
      const loss = Math.round(member.maxHp * 0.2);
      member.hp = Math.max(8, member.hp - loss);
      member.upsetStomach = true;
      sfx.play("rot");
      state.floatTexts.push({ x: member.x, y: member.y - 54, text: `🤢 배탈! -${loss}`, color: "#ff6b6b", life: 1.2 });
      setLog(`🤢 ${member.name} 배탈! (HP -${loss}, 다음 전투 공속 저하)`);
    }
    if (!state.bag.some((x) => x.uid === state.selectedBagUid)) state.selectedBagUid = state.bag.length ? state.bag[0].uid : null;
    saveRunState();
    renderDeck();
    return;
  }

  const trait = getBiomeTrait();
  const isPeak = isFermentPeak(food);
  const peakMult = isPeak ? (food.isDish ? 1.6 : 1.8) : 1;
  const fermentEnvMult = food.cat === "ferment" || food.isAgingDish ? 1 + (trait.fermentBonus || 0) : 1;
  const foodMult = peakMult * fermentEnvMult;
  const healMult = trait.healMult || 1;

  let hpGain = Math.round((food.hp || 0) * foodMult);
  let atkGain = Math.round((food.atk || 0) * foodMult);
  let defGain = Math.round((food.def || 0) * foodMult);
  let spdGain = +((food.spdDelta || 0) * foodMult).toFixed(2);
  let critGain = +((food.critDelta || 0) * foodMult).toFixed(3);
  let syn = isPeak ? ` [✨숙성완성 ×${peakMult}!]` : "";
  if (fermentEnvMult > 1) syn += ` [🍄포자발효+${Math.round((fermentEnvMult - 1) * 100)}%]`;

  if (member.humanType === "bardo" && food.cat === "umami") {
    hpGain = Math.round(hpGain * 1.35);
    atkGain = Math.round(atkGain * 1.35);
    syn += " [🥩감칠맛×1.35]";
  } else if (member.humanType === "mina" && food.isDish) {
    hpGain = Math.round(hpGain * 1.35);
    atkGain = Math.round(atkGain * 1.35);
    const minaHeal = Math.round(25 * healMult);
    state.party.forEach((p) => { if (p.hp > 0) p.hp = Math.min(p.maxHp, p.hp + minaHeal); });
    syn += ` [🍳셰프×1.35+파티힐+${minaHeal}]`;
  } else if (member.humanType === "serin" && food.cat === "ferment") {
    hpGain = Math.round(hpGain * 1.4);
    atkGain = Math.round(atkGain * 1.4);
    syn += " [🍄발효×1.4]";
  } else if (member.humanType === "kain" && food.cat === "pungent") {
    atkGain += 7;
    syn += " [🌶️ATK+7]";
  } else if (member.humanType === "arin" && food.cat === "rich") {
    defGain += 4;
    syn += " [🛡️DEF+4]";
  }
  if (member.humanType === "bram") {
    hpGain += 18;
    syn += " [💥HP+18]";
  }

  member.maxHp = Math.max(40, member.maxHp + hpGain);
  member.hp = Math.max(1, Math.min(member.maxHp, member.hp));

  let healLog = "";
  if (food.partyHealPct > 0) {
    const effPct = food.partyHealPct * healMult * (food.isAgingDish && isPeak ? 1.6 : 1);
    state.party.forEach((p) => {
      if (p.hp <= 0) return;
      const healAmt = Math.max(10, Math.round(p.maxHp * effPct));
      p.hp = Math.min(p.maxHp, p.hp + healAmt);
      state.floatTexts.push({ x: p.x, y: p.y - 54, text: `💚+${healAmt}`, color: "#69db7c", life: 1.0 });
    });
    healLog = ` [💚파티 회복 +${Math.round(effPct * 100)}%]`;
  } else if (food.healPct > 0) {
    const effPct = food.healPct * healMult * (food.isAgingDish && isPeak ? 1.6 : 1);
    const healAmt = Math.max(12, Math.round(member.maxHp * effPct));
    member.hp = Math.min(member.maxHp, member.hp + healAmt);
    state.floatTexts.push({ x: member.x, y: member.y - 68, text: `💚+${healAmt}`, color: "#69db7c", life: 1.0 });
    healLog = ` [💚+${healAmt} 회복]`;
  }

  member.atk = Math.max(6, member.atk + atkGain);
  member.def = Math.max(0, member.def + defGain);
  member.spd = +Math.max(0.55, Math.min(2.4, member.spd + spdGain)).toFixed(2);
  member.crit = +Math.max(0, Math.min(0.85, (member.crit || 0.05) + critGain)).toFixed(3);

  member.foodHp = (member.foodHp || 0) + hpGain;
  member.foodAtk = (member.foodAtk || 0) + atkGain;
  member.foodDef = (member.foodDef || 0) + defGain;
  member.foodSpd = +((member.foodSpd || 0) + spdGain).toFixed(2);
  member.foodCrit = +((member.foodCrit || 0) + critGain).toFixed(3);
  member.eaten += 1;

  if (food.augment) {
    addOrStackPassive(member, food.augment);
  }

  consumeOneFromStack(foodUid);
  if (!state.bag.some((x) => x.uid === state.selectedBagUid)) state.selectedBagUid = state.bag.length ? state.bag[0].uid : null;

  sfx.play("eat");
  member.recoil = 1;
  state.floatTexts.push({ x: member.x, y: member.y - 54, text: `😋 ${food.icon} 강화!`, color: "#ffd43b", life: 1.0 });
  setLog(`🍽️ ${member.name} [${food.name}] 섭취!${syn}${healLog} (포만 ${member.fullness}/${MAX_FULLNESS})`);
  saveRunState();
  renderDeck();
}

function buyHunter(hunterId) {
  const cost = getNextRecruitCost();
  if (cost === null || state.gold < cost) return;
  state.gold -= cost;
  const tpl = HUNTER_POOL[hunterId];
  const cell = findEmptyGridCell(tpl.rangeType === "melee");
  state.party.push(instantiateHunter(hunterId, cell.col, cell.row, cost));
  state.shopCandidates = state.shopCandidates.filter((id) => id !== hunterId);
  sfx.play("cook");
  saveRunState();
  updateHud();
  renderDeck();
  setLog(`🤝 [${tpl.name}]을(를) ${cost}G에 영입했습니다! (${state.party.length}/${MAX_PARTY_SIZE}명)`);
}

const LEGACY_CARRY_LIMIT = 3;

function getInheritanceCarryOptions(donor) {
  return (donor.passives || []).filter((passive) => passive.id.startsWith("leg_") || passive.isPrismatic);
}

function chooseInheritanceCarry(donor, successorId, cost) {
  const options = getInheritanceCarryOptions(donor);
  if (options.length <= LEGACY_CARRY_LIMIT) {
    executeInheritance(donor.id, successorId, cost);
    return;
  }
  const stage = state.stage;
  const phase = state.phase;
  const kept = new Set(options.slice(0, LEGACY_CARRY_LIMIT).map((effect) => effect.id));
  const repaint = () => {
    el.inheritTitle.textContent = `이어갈 기존 계승·공명 3개 선택 (${kept.size}/3 · ${cost}G)`;
    el.inheritList.innerHTML = "";
    const note = document.createElement("div");
    note.className = "inh-stats";
    note.textContent = "기본 순서가 미리 선택됩니다. 하나를 빼고 바꿀 수 있으며, 떠나는 헌터의 고유 계승은 별도로 이어집니다.";
    el.inheritList.appendChild(note);
    options.forEach((effect) => {
      const isKept = kept.has(effect.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "inherit-card";
      btn.setAttribute("aria-pressed", String(isKept));
      btn.textContent = `${isKept ? "✓ 유지" : "＋ 교체"} · ${effect.label}`;
      btn.disabled = !isKept && kept.size >= LEGACY_CARRY_LIMIT;
      btn.addEventListener("click", () => {
        if (kept.has(effect.id)) kept.delete(effect.id);
        else if (kept.size < LEGACY_CARRY_LIMIT) kept.add(effect.id);
        repaint();
      });
      el.inheritList.appendChild(btn);
    });
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = "inherit-card";
    confirm.textContent = `🧬 선택한 3개로 계승 (${cost}G)`;
    confirm.disabled = kept.size !== LEGACY_CARRY_LIMIT;
    confirm.addEventListener("click", () => {
      if (kept.size !== LEGACY_CARRY_LIMIT || el.inheritModal.classList.contains("hidden")) return;
      if (state.stage !== stage || state.phase !== phase || !state.party.includes(donor) ||
          donor.hp <= 0 || donor.eaten < MIN_EATEN_FOR_INHERIT || !state.shopCandidates.includes(successorId) ||
          state.party.some((member) => member.id === successorId) || state.gold < cost) {
        el.inheritModal.classList.add("hidden");
        setLog("⚠️ 계승 조건이 바뀌었습니다. 현재 상점에서 다시 선택하세요.");
        return;
      }
      executeInheritance(donor.id, successorId, cost, kept);
    });
    el.inheritList.appendChild(confirm);
  };
  repaint();
}

function openInheritModal(newHunterId) {
  const newTpl = HUNTER_POOL[newHunterId];
  const inheritCost = 20;
  if (state.gold < inheritCost) {
    setLog(`⚠️ 계승 교체에는 ${inheritCost}G가 필요합니다!`);
    return;
  }

  el.inheritTitle.textContent = `[${newTpl.name}]에게 누구의 미식을 계승할까요? (${inheritCost}G)`;
  el.inheritList.innerHTML = "";

  state.party.forEach((oldH) => {
    const eligible = oldH.eaten >= MIN_EATEN_FOR_INHERIT;
    const inhHp = Math.round((oldH.foodHp || 0) * 0.5);
    const inhAtk = Math.round((oldH.foodAtk || 0) * 0.5);
    const inhDef = Math.round((oldH.foodDef || 0) * 0.5);
    const legacy = HUNTER_POOL[oldH.id]?.legacy;

    const card = document.createElement("div");
    card.className = `inherit-card${eligible ? "" : " locked"}`;
    card.innerHTML = `
      <div class="inh-top">${oldH.name} (먹방 ${oldH.eaten}회)</div>
      <div class="inh-stats">
        ${
          eligible
            ? `50% 계승: HP ${inhHp >= 0 ? "+" : ""}${inhHp} / ATK +${inhAtk} / DEF +${inhDef}`
            : `🔒 음식 ${MIN_EATEN_FOR_INHERIT}회 이상 섭취해야 계승 가능! (현재 ${oldH.eaten}회)`
        }
      </div>
      <div class="inh-legacy">${legacy ? legacy.label : "🧬 계승 능력"}</div>
    `;
    if (eligible) {
      card.addEventListener("click", () => chooseInheritanceCarry(oldH, newHunterId, inheritCost));
    }
    el.inheritList.appendChild(card);
  });

  el.inheritModal.classList.remove("hidden");
}

function executeInheritance(oldHunterId, newHunterId, cost, chosenCarry = null) {
  const idx = state.party.findIndex((p) => p.id === oldHunterId);
  if (idx === -1 || state.gold < cost) return;

  const oldH = state.party[idx];
  const options = getInheritanceCarryOptions(oldH);
  let carried = options.slice(0, LEGACY_CARRY_LIMIT);
  if (chosenCarry) {
    carried = options.filter((effect) => chosenCarry.has(effect.id));
    if (chosenCarry.size !== LEGACY_CARRY_LIMIT || carried.length !== LEGACY_CARRY_LIMIT) return;
  }
  const inhHp = Math.round((oldH.foodHp || 0) * 0.5);
  const inhAtk = Math.round((oldH.foodAtk || 0) * 0.5);
  const inhDef = Math.round((oldH.foodDef || 0) * 0.5);
  const inhSpd = +((oldH.foodSpd || 0) * 0.5).toFixed(2);
  const inhCrit = +((oldH.foodCrit || 0) * 0.5).toFixed(3);
  const legacy = HUNTER_POOL[oldH.id]?.legacy;

  state.gold -= cost;
  const freshNew = instantiateHunter(newHunterId, oldH.gridCol, oldH.gridRow, cost);
  freshNew.maxHp = Math.max(40, freshNew.maxHp + inhHp);
  freshNew.hp = freshNew.maxHp;
  freshNew.atk = Math.max(6, freshNew.atk + inhAtk);
  freshNew.def = Math.max(0, freshNew.def + inhDef);
  freshNew.spd = +Math.max(0.55, Math.min(2.4, freshNew.spd + inhSpd)).toFixed(2);
  freshNew.crit = +Math.max(0, Math.min(0.85, freshNew.crit + inhCrit)).toFixed(3);
  freshNew.foodHp = inhHp;
  freshNew.foodAtk = inhAtk;
  freshNew.foodDef = inhDef;
  freshNew.foodSpd = inhSpd;
  freshNew.foodCrit = inhCrit;

  carried.forEach((p) => freshNew.passives.push({ ...p }));
  if (legacy && !hasPassive(freshNew, legacy.id)) freshNew.passives.push({ ...legacy });

  let resMsg = "";
  const ownedIds = new Set(freshNew.passives.map((p) => p.id));
  LEGACY_RESONANCES.forEach((res) => {
    if (!ownedIds.has(res.id) && res.req.every((reqId) => ownedIds.has(reqId))) {
      freshNew.passives.push({ ...res });
      ownedIds.add(res.id);
      state.discoveredResonances.add(res.id);
      localStorage.setItem(STORAGE_RESONANCE_KEY, JSON.stringify([...state.discoveredResonances]));
      state.shake = 14;
      state.floatTexts.push({ x: freshNew.x, y: freshNew.y - 64, text: `🌟 공명 발견!!`, color: "#ffe066", life: 1.6 });
      resMsg += ` 🌟숨겨진 계승 공명 발견: [${res.label}]!`;
    }
  });

  state.party[idx] = freshNew;
  state.shopCandidates = state.shopCandidates.filter((id) => id !== newHunterId);
  el.inheritModal.classList.add("hidden");
  sfx.play("cook");
  saveRunState();
  updateHud();
  renderDeck();
  setLog(`🧬 계승 완료! [${freshNew.name}] 50% 스탯 + [${legacy?.label}] 획득!${resMsg}`);
}

function rerollShop() {
  if (state.freeRerollAvailable) {
    state.freeRerollAvailable = false;
  } else {
    if (state.gold < 10) return;
    state.gold -= 10;
  }
  rollShopCandidates();
  sfx.play("pickup");
  saveRunState();
  updateHud();
  renderShopTab();
}

function updateHud() {
  const nextShift = Math.floor((state.stage - 1) / BIOME_SHIFT_INTERVAL) * BIOME_SHIFT_INTERVAL + BIOME_SHIFT_INTERVAL + 1;
  const biome = BIOMES[state.biomeId] || BIOMES.saltflats;
  el.btnMode.textContent = state.mode === "classic" ? "🏆 클래식 200F" : "♾️ 무한 모드";
  el.btnAuto.textContent = state.autoAdvance ? "🔁 자동: ON" : "🔁 자동: OFF";
  el.btnAuto.classList.toggle("active-auto", state.autoAdvance);
  el.hudBiome.textContent = biome.name;
  el.hudWave.textContent = state.mode === "classic" ? `${state.stage}F / 200F` : `${state.stage}F (무한)`;
  el.hudGold.textContent = `💰 ${state.gold}G`;
  el.waveProgressFill.style.width = state.mode === "classic" ? `${Math.min(100, (state.stage / CLASSIC_MAX_FLOOR) * 100)}%` : "100%";
  el.hudStatus.textContent =
    state.phase === "prep"
      ? "🛠️ 진형·요리·영입 세팅 중"
      : state.phase === "battle"
      ? `⚔️ AI 전투 (W${state.subWave}/${state.maxSubWaves})`
      : state.phase === "event"
      ? "⚠️ 돌발 이벤트!"
      : state.phase === "biomeChoice"
      ? "🧭 사냥터 선택!"
      : "🏁 종료";
  const traitText = biome.trait ? ` · ${biome.trait.label}(${biome.trait.desc})` : "";
  el.biomeNextHint.textContent = `🗺️ 현재: ${biome.name}${traitText} · 다음 이동: ${nextShift}F`;
}

function renderDeck() {
  el.partyCountBadge.textContent = `${state.party.length}/${MAX_PARTY_SIZE}`;
  el.bagCountBadge.textContent = `${state.bag.length}/${MAX_BAG_SLOTS}`;
  el.cookLeftBadge.textContent = `${state.cooksLeftThisStage}회`;
  const rCost = getNextRecruitCost();
  el.shopCostBadge.textContent = rCost ? `${rCost}G` : "MAX";
  el.codexCountBadge.textContent = `${state.discoveredDishes.size + state.discoveredResonances.size}/${TAG_RECIPES.length + 1 + LEGACY_RESONANCES.length}`;
  el.courseCountBadge.textContent = `${getCourseFilledCount()}/8`;

  renderPartyTab();
  renderFormationControls();
  renderBagTab();
  renderCookTab();
  renderShopTab();
  renderCodexTab();
  renderFullCourseTab();
}

function renderDpsMeter() {
  if (!el.dpsRows) return;
  const maxVal = Math.max(1, ...state.party.map((p) => Math.max(state.battleStats[p.id]?.dmg || 0, state.battleStats[p.id]?.heal || 0)));
  el.dpsRows.innerHTML = state.party
    .map((p) => {
      const st = state.battleStats[p.id] || { dmg: 0, heal: 0 };
      const isH = st.heal > st.dmg;
      const val = isH ? st.heal : st.dmg;
      return `
        <div class="dps-row">
          <div class="dps-row-head"><span>${p.name.split(" ").pop()}</span><span>${isH ? `💚${st.heal}` : `⚔️${st.dmg}`}</span></div>
          <div class="dps-bar-track"><div class="dps-bar-fill${isH ? " heal" : ""}" style="width:${Math.round((val / maxVal) * 100)}%"></div></div>
        </div>
      `;
    })
    .join("");
}

function renderFormationControls() {
  if (!el.formationControls) return;
  const canEdit = state.phase === "prep";
  const rowsHtml = [];
  for (let r = 0; r < GRID_ROWS.length; r++) {
    for (let c = 0; c < GRID_COLS.length; c++) {
      const occ = state.party.find((p) => p.gridCol === c && p.gridRow === r);
      const isSel = occ && occ.id === state.selectedHunterId;
      const posLabel = `${c === 1 ? "전열" : "후열"}${r + 1}`;
      const text = occ ? `${occ.name.split(" ").pop()} (${posLabel})` : `빈 ${posLabel}`;
      rowsHtml.push(
        `<button class="fm-btn${isSel ? " selected" : ""}${occ ? " occupied" : ""}" data-col="${c}" data-row="${r}" ${canEdit ? "" : "disabled"}>${text}</button>`
      );
    }
  }
  el.formationControls.innerHTML = `<div class="fm-label">📱 모바일 진형 배치 (헌터 선택 → 이동할 칸 터치)</div><div class="fm-grid">${rowsHtml.join("")}</div>`;
  el.formationControls.querySelectorAll(".fm-btn").forEach((btn) => {
    btn.addEventListener("click", () => selectFormationCell(Number(btn.dataset.col), Number(btn.dataset.row)));
  });
}

function renderPartyTab() {
  const selFood = state.bag.find((x) => x.uid === state.selectedBagUid);
  el.partyGrid.innerHTML = "";

  for (let i = 0; i < MAX_PARTY_SIZE; i++) {
    const p = state.party[i];
    if (!p) {
      const cost = RECRUIT_COSTS[i] || 100;
      const diff = cost - state.gold;
      const empty = document.createElement("div");
      empty.className = `party-card empty-slot${diff <= 0 ? " affordable" : ""}`;
      empty.innerHTML = `<strong>🔒 슬롯 ${i + 1} (${cost}G)</strong><span>${diff <= 0 ? "✨ 영입 가능 → 상점" : `${diff}G 부족 · 상점 보기`}</span>`;
      empty.addEventListener("click", () => switchTab("shop"));
      el.partyGrid.appendChild(empty);
      continue;
    }

    const hpPct = Math.max(0, Math.round((p.hp / p.maxHp) * 100));
    const rLabel = p.rangeType === "melee" ? "근" : "원";
    const card = document.createElement("div");
    card.className = `party-card${selFood ? " feedable" : ""}`;
    card.innerHTML = `
      <div class="p-head">
        <div class="p-portrait">${getHumanPortraitSVG(p.humanType)}</div>
        <div style="min-width:0;">
          <div class="p-name" style="font-size:12px;">${p.name.split(" ").pop()}<span class="range-pill ${p.rangeType}">${rLabel}</span></div>
          <div class="p-role" style="font-size:10px;">${p.synergyTitle}</div>
        </div>
      </div>
      <div class="fullness-row"><span>위장</span><span>${"🍗".repeat(p.fullness)}${"▫️".repeat(MAX_FULLNESS - p.fullness)}</span></div>
      <div class="p-hp-bar"><div class="p-hp-fill" style="width:${hpPct}%"></div></div>
      <div class="p-stats"><span>${p.hp <= 0 ? `<strong style="color:#ff8787;">💀 전투 불능 (종료 시 영구 이탈)</strong>` : `HP ${p.hp}/${p.maxHp}`}</span><span>ATK ${p.atk} · DEF ${p.def}</span></div>
      <div class="p-stats"><span>SPD ${p.spd}</span><span>CRIT ${Math.round((p.crit || 0.05) * 100)}%</span></div>
      <div class="p-passives">${
        p.passives.length
          ? p.passives
              .map((ps) => {
                const cls = ps.isPrismatic ? " prismatic" : ps.id.startsWith("aug_") ? " augment" : "";
                const st = ps.stacks && ps.stacks > 1 ? ` ×${ps.stacks}` : "";
                return `<span class="p-chip${cls}">${ps.label}${st}</span>`;
              })
              .join("")
          : ""
      }</div>
    `;
    if (selFood) {
      card.addEventListener("click", () => feedMember(p.id, selFood.uid));
    }
    el.partyGrid.appendChild(card);
  }

  el.quickFeedList.innerHTML = "";
  if (state.bag.length === 0) {
    el.quickFeedList.innerHTML = `<span class="muted">가방이 비어 있습니다.</span>`;
  } else {
    state.bag.forEach((item) => {
      const btn = document.createElement("button");
      const isHealItem = (item.healPct || 0) > 0 || (item.partyHealPct || 0) > 0;
      const peak = isFermentPeak(item);
      const expTag = item.isSpoiled
        ? "🤢도박"
        : item.isDish
        ? item.isPermanent
          ? isHealItem ? "💚영구" : "♾️영구"
          : peak ? "✨숙성!" : `${isHealItem ? "💚" : ""}⏳${item.freshness}`
        : peak ? "✨숙성!" : `⏳${item.freshness}`;
      const qtyTag = item.qty > 1 ? ` ×${item.qty}` : "";
      const expiring = !item.isPermanent && !item.isSpoiled && !peak && item.freshness <= 1;
      btn.className = `qf-pill${item.isDish ? " dish" : ""}${item.isSpoiled ? " spoiled" : ""}${expiring ? " expiring" : ""}${state.selectedBagUid === item.uid ? " selected" : ""}`;
      btn.textContent = `${item.icon} ${item.name}${qtyTag} (${expTag})`;
      btn.addEventListener("click", () => {
        state.selectedBagUid = state.selectedBagUid === item.uid ? null : item.uid;
        renderPartyTab();
      });
      el.quickFeedList.appendChild(btn);
    });
  }
}

function renderBagTab() {
  el.invGrid.innerHTML = "";
  for (let i = 0; i < MAX_BAG_SLOTS; i++) {
    const item = state.bag[i];
    const slot = document.createElement("div");
    if (!item) {
      slot.className = "inv-slot";
      slot.style.opacity = "0.35";
      slot.style.cursor = "default";
      slot.innerHTML = `<span class="s-name">빈 칸</span>`;
      el.invGrid.appendChild(slot);
      continue;
    }
    const peak = isFermentPeak(item);
    const expiring = !item.isPermanent && !item.isSpoiled && !peak && item.freshness <= 1;
    const isHealItem = (item.healPct || 0) > 0 || (item.partyHealPct || 0) > 0;
    const slotTag = item.isSpoiled
      ? "저주"
      : item.isDish
      ? item.isPermanent
        ? isHealItem ? "💚영구" : "♾️영구"
        : peak ? "✨숙성" : `${isHealItem ? "💚" : ""}⏳${item.freshness}`
      : peak ? "✨숙성" : `⏳${item.freshness}`;
    slot.className = `inv-slot${item.isDish ? " dish" : ""}${item.isSpoiled ? " spoiled" : ""}${expiring ? " expiring" : ""}${state.selectedBagUid === item.uid ? " selected" : ""}`;
    slot.innerHTML = `
      <span class="s-exp">${slotTag}</span>
      <span class="s-ico">${item.icon}</span>
      <span class="s-name">${item.name}</span>
      ${item.qty > 1 ? `<span class="s-qty-badge">×${item.qty}</span>` : ""}
    `;
    slot.addEventListener("click", () => {
      state.selectedBagUid = item.uid;
      renderBagTab();
    });
    el.invGrid.appendChild(slot);
  }

  const sel = state.bag.find((x) => x.uid === state.selectedBagUid);
  if (!sel) {
    el.bagDetailPanel.innerHTML = `<div class="detail-empty">가방에서 식재료나 요리를 클릭하면<br>판매(💰) 또는 먹이기(🍽️)가 가능합니다.</div>`;
  } else {
    const price = getSellPrice(sel);
    const peak = isFermentPeak(sel);
    const expInfo = sel.isSpoiled
      ? `<div class="detail-exp" style="color:#b2f2bb">🤢 상한 음식 (판매·폐기 불가! 먹어서 치워야 함)</div>`
      : sel.isDish && sel.isPermanent
      ? `<div class="detail-exp" style="color:#69db7c">♾️ 영구 보존 요리 (유통기한 없음 · 보유 ${sel.qty}개)</div>`
      : sel.isDish && peak
      ? `<div class="detail-exp" style="color:#ffd43b">✨ 발효 숙성 요리 절정! (효과·회복·판매가 ×1.6 · ⏳${sel.freshness} · 보유 ${sel.qty}개)</div>`
      : sel.isDish
      ? `<div class="detail-exp" style="color:${sel.freshness <= 1 ? "#ff6b6b" : "#a5d8ff"}">🍲 유한 보존 요리 (⏳${sel.freshness} 스테이지 남음 · 보유 ${sel.qty}개)</div>`
      : peak
      ? `<div class="detail-exp" style="color:#ffd43b">✨ 발효 숙성 절정! (효과·판매가 ×1.8 · ⏳${sel.freshness})</div>`
      : `<div class="detail-exp" style="color:${sel.freshness <= 1 ? "#ff6b6b" : "#ffd8a8"}">⏳ 유통기한: ${sel.freshness} 스테이지 · 보유 ${sel.qty}개</div>`;

    el.bagDetailPanel.innerHTML = `
      <div class="detail-title">${sel.icon} ${sel.name}</div>
      ${expInfo}
      <div class="detail-desc">${sel.desc}</div>
      <button id="btn-sell-sel" class="sell-btn-sm" ${sel.isSpoiled ? "disabled" : ""}>
        ${sel.isSpoiled ? "🚫 상한 음식은 판매 불가 (0G)" : `💰 상점에 1개 팔기 (+${price}G)`}
      </button>
      <div class="detail-feed-btns" id="detail-feed-btns"></div>
    `;
    if (!sel.isSpoiled) {
      document.getElementById("btn-sell-sel").addEventListener("click", () => sellItem(sel.uid));
    }
    const box = document.getElementById("detail-feed-btns");
    state.party.forEach((p) => {
      const b = document.createElement("button");
      b.className = "feed-btn-sm";
      b.textContent = `🍽️ ${p.name} 먹이기 (포만 ${p.fullness}/${MAX_FULLNESS})`;
      b.addEventListener("click", () => feedMember(p.id, sel.uid));
      box.appendChild(b);
    });
  }
}

function renderCookTab() {
  el.potTitle.textContent = `🔥 구르메 냄비 (이번 스테이지 남은 요리: ${state.cooksLeftThisStage}회)`;
  const raws = state.bag.filter((x) => !x.isDish && !x.isSpoiled);
  el.cookIngGrid.innerHTML = "";
  if (raws.length === 0) {
    el.cookIngGrid.innerHTML = `<div class="muted" style="grid-column:1/-1;padding:18px;text-align:center;">보유한 신선한 생재료가 없습니다.</div>`;
  } else {
    raws.forEach((item) => {
      const inPotCount = state.potUids.filter((u) => u === item.uid).length;
      const peak = isFermentPeak(item);
      const slot = document.createElement("div");
      slot.className = `inv-slot${inPotCount > 0 ? " selected" : ""}`;
      slot.innerHTML = `
        <span class="s-exp">${inPotCount > 0 ? `냄비(${inPotCount})` : peak ? "✨숙성" : `⏳${item.freshness}`}</span>
        <span class="s-ico">${item.icon}</span>
        <span class="s-name">${item.name}</span>
        ${item.qty > 1 ? `<span class="s-qty-badge">×${item.qty}</span>` : ""}
      `;
      slot.addEventListener("click", () => addToPot(item.uid));
      el.cookIngGrid.appendChild(slot);
    });
  }

  const a = state.bag.find((x) => x.uid === state.potUids[0]);
  const b = state.bag.find((x) => x.uid === state.potUids[1]);
  el.potSlot0.innerHTML = a ? `<span style="font-size:20px">${a.icon}</span><span>[${TASTE_LABELS[a.cat]}] ${a.name}</span>` : "재료 1";
  el.potSlot0.className = `pot-slot${a ? " filled" : ""}`;
  el.potSlot1.innerHTML = b ? `<span style="font-size:20px">${b.icon}</span><span>[${TASTE_LABELS[b.cat]}] ${b.name}</span>` : "재료 2";
  el.potSlot1.className = `pot-slot${b ? " filled" : ""}`;

  if (state.cooksLeftThisStage <= 0) {
    el.potResultBox.textContent = "이번 스테이지 요리 횟수(1회)를 모두 사용했습니다!";
    el.btnCookNow.disabled = true;
  } else if (a && b) {
    const res = getRecipeResult(a, b);
    const q = getFreshnessQuality(a, b);
    if (state.discoveredDishes.has(res.name)) {
      el.potResultBox.innerHTML = `<strong>${res.icon} ${q.label} ${res.name}</strong><br>${res.desc}`;
    } else {
      el.potResultBox.innerHTML = `<strong>❓ 미지의 요리 (${q.label} ???)</strong><br>아직 도감에 없는 맛 태그 조합입니다!`;
    }
    el.btnCookNow.disabled = false;
  } else {
    el.potResultBox.textContent = "서로 다른 맛 태그의 생재료 2개를 넣어 새로운 증강 요리를 발견하세요!";
    el.btnCookNow.disabled = true;
  }

  el.recipeList.innerHTML = "";
  const unlocked = TAG_RECIPES.filter((r) => state.discoveredDishes.has(r.name));
  if (unlocked.length === 0) {
    el.recipeList.innerHTML = `<div class="muted" style="padding:14px;text-align:center;">발견한 태그 요리가 아직 없습니다.</div>`;
  } else {
    unlocked.forEach((r) => {
      const row = document.createElement("div");
      row.className = "recipe-row";
      row.innerHTML = `<div class="r-top">${r.icon} ${r.name}</div><div class="r-need">[${TASTE_LABELS[r.pair[0]]}] + [${TASTE_LABELS[r.pair[1]]}]</div>`;
      row.addEventListener("click", () => {
        if (state.cooksLeftThisStage <= 0) return;
        const m0 = state.bag.find((x) => !x.isDish && !x.isSpoiled && x.cat === r.pair[0]);
        const m1 = state.bag.find((x) => !x.isDish && !x.isSpoiled && x.cat === r.pair[1] && (x.uid !== (m0 && m0.uid) || x.qty >= 2));
        if (m0 && m1) {
          state.potUids = [m0.uid, m1.uid];
          renderCookTab();
        }
      });
      el.recipeList.appendChild(row);
    });
  }
}

function renderShopTab() {
  const cost = getNextRecruitCost();
  const hasInheritDonor = state.party.some((p) => p.eaten >= MIN_EATEN_FOR_INHERIT);
  el.btnShopReroll.textContent = state.freeRerollAvailable ? "🎲 무료 리롤 (4세트!)" : "🎲 리롤 (10G)";
  el.btnShopReroll.disabled = !state.freeRerollAvailable && state.gold < 10;

  el.shopCards.innerHTML = "";
  state.shopCandidates.forEach((id) => {
    const h = HUNTER_POOL[id];
    if (!h) return;
    const rLabel = h.rangeType === "melee" ? "근거리" : "원거리";
    const card = document.createElement("div");
    card.className = "shop-card";
    card.innerHTML = `
      <div>
        <div class="shop-card-head">
          <div class="p-portrait">${getHumanPortraitSVG(h.humanType)}</div>
          <div>
            <div class="p-name">${h.name}<span class="range-pill ${h.rangeType}">${rLabel}</span></div>
            <div class="p-role">${h.role} · HP ${h.hp} / ATK ${h.atk}</div>
          </div>
        </div>
        <div class="p-trait" style="margin-top:6px;">${h.synergyTitle}</div>
        <div class="muted">${h.synergyDesc}</div>
      </div>
      <div class="shop-actions">
        ${cost !== null ? `<button class="shop-buy-btn" ${state.gold < cost ? "disabled" : ""}>💰 ${cost}G 신규 영입</button>` : ""}
        <button class="shop-inherit-btn" ${!hasInheritDonor || state.gold < 20 ? "disabled" : ""}>
          🧬 20G 연쇄 계승 ${hasInheritDonor ? "(50% 승계)" : `(먹방 ${MIN_EATEN_FOR_INHERIT}회+ 필요)`}
        </button>
      </div>
    `;
    const buyBtn = card.querySelector(".shop-buy-btn");
    if (buyBtn) buyBtn.addEventListener("click", () => buyHunter(id));
    card.querySelector(".shop-inherit-btn").addEventListener("click", () => openInheritModal(id));
    el.shopCards.appendChild(card);
  });
}

function renderCodexTab() {
  el.codexGrid.innerHTML = "";
  const dishEntries = [
    ...TAG_RECIPES.map((r) => {
      const pTag = r.shelfLife == null ? "♾️영구" : r.preserveType === "aging" ? `✨숙성 ⏳${r.shelfLife}` : `⏳${r.shelfLife}`;
      return {
        name: r.name,
        icon: r.icon,
        pairText: `[${TASTE_LABELS[r.pair[0]]}] + [${TASTE_LABELS[r.pair[1]]}] · ${pTag}`,
        desc: r.desc,
      };
    }),
    { name: GENERIC_STEW_NAME, icon: "🍲", pairText: "동일 태그 생재료 2개 조합 · ⏳3", desc: "🍲 중기 응급 회복(⏳3 · 포만2): 먹은 헌터 HP 25% 즉시 회복 & 기본 체급 보충" },
  ];

  dishEntries.forEach((entry) => {
    const unlocked = state.discoveredDishes.has(entry.name);
    const card = document.createElement("div");
    card.className = `codex-card ${unlocked ? "unlocked" : "locked"}`;
    card.innerHTML = unlocked
      ? `<div class="cx-top">${entry.icon} ${entry.name}</div><div class="cx-pair">${entry.pairText}</div><div class="cx-desc">${entry.desc}</div>`
      : `<div class="cx-top">❓ 미발견 요리</div><div class="cx-pair">맛 태그: ??? + ???</div><div class="cx-desc">요리 탭에서 직접 조합해 발견하세요!</div>`;
    el.codexGrid.appendChild(card);
  });

  LEGACY_RESONANCES.forEach((res) => {
    const unlocked = state.discoveredResonances.has(res.id);
    const card = document.createElement("div");
    card.className = `codex-card ${unlocked ? "unlocked resonance" : "locked"}`;
    if (unlocked) {
      const reqNames = res.req
        .map((lid) => Object.values(HUNTER_POOL).find((h) => h.legacy.id === lid)?.name.split(" ").pop() || lid)
        .join(" + ");
      card.innerHTML = `<div class="cx-top">${res.label.split("(")[0].trim()}</div><div class="cx-pair">계승 조합: ${reqNames}</div><div class="cx-desc">${res.label}</div>`;
    } else {
      card.innerHTML = `<div class="cx-top">❓ 미발견 계승 공명</div><div class="cx-pair">헌터 계승: ??? + ???</div><div class="cx-desc">연쇄 계승 중 특정 계승 2개가 만나면 각성합니다!</div>`;
    }
    el.codexGrid.appendChild(card);
  });
}

function renderFullCourseTab() {
  const filled = getCourseFilledCount();
  el.setBonuses.innerHTML = SET_TIERS.map((t) => `<span class="set-chip${filled >= t.count ? " active" : ""}">${t.label}</span>`).join("");

  const knownKeys = new Set([
    ...state.discoveredDishes,
    ...state.bag.filter((x) => !x.isSpoiled).map((x) => (x.isDish ? x.baseDishName || x.name : x.baseId)),
  ]);

  el.courseGrid.innerHTML = "";
  FULL_COURSE_SLOTS.forEach((slot) => {
    const current = state.fullCourse[slot.id];
    const match = slot.accept.find((k) => knownKeys.has(k));
    const div = document.createElement("div");
    div.className = `course-slot${current ? " filled" : ""}`;
    if (current) {
      div.innerHTML = `<div class="cs-label">${slot.label}</div><div class="cs-val">${current}</div><div class="cs-hint">✅ 영구 등록</div>`;
    } else if (match) {
      const label = INGREDIENTS[match] ? `${INGREDIENTS[match].icon} ${INGREDIENTS[match].name}` : `🍳 ${match}`;
      div.innerHTML = `<div class="cs-label">${slot.label}</div><div class="cs-val" style="color:#69db7c">클릭해 등록!</div><div class="cs-hint">${label}</div>`;
      div.addEventListener("click", () => {
        state.fullCourse[slot.id] = label;
        localStorage.setItem(STORAGE_COURSE_KEY, JSON.stringify(state.fullCourse));
        sfx.play("cook");
        setLog(`🍽️ 풀코스 [${slot.label}]에 ${label} 영구 등록!`);
        renderDeck();
      });
    } else {
      div.innerHTML = `<div class="cs-label">${slot.label}</div><div class="cs-val" style="color:#6c757d">비어 있음</div><div class="cs-hint">관련 음식 획득 필요</div>`;
    }
    el.courseGrid.appendChild(div);
  });
}

function showEndModal(isWin) {
  localStorage.removeItem(STORAGE_RUN_KEY);
  el.endIcon.textContent = isWin ? "💎" : "💀";
  el.endTitle.textContent = isWin ? "200F 정복! 결정수 보석육 획득!" : `${state.stage}F에서 파티 전멸...`;
  el.endDesc.textContent = isWin
    ? "진형 배치, 식재료 경제, 중첩 요리 증강, 연쇄 계승까지 완벽하게 해내며 200층을 정복했습니다!"
    : "생재료로 체급을 올리고, 맛 태그 요리를 중첩시켜 시너지 빌드를 완성해 보세요!";
  el.endStats.innerHTML =
    `<div style="color:#ffd43b;font-weight:800;margin-bottom:6px;">💰 최종 골드: ${state.gold}G · 💀 전사 이탈: ${state.fallenCount}명 · 📖 도감: ${state.discoveredDishes.size + state.discoveredResonances.size}/${TAG_RECIPES.length + 1 + LEGACY_RESONANCES.length} · 🍽️ 풀코스: ${getCourseFilledCount()}/8</div>` +
    state.party.map((p) => `<strong>${p.name}</strong> — HP ${p.maxHp} / ATK ${p.atk} / DEF ${p.def}`).join("<br>");
  el.endModal.classList.remove("hidden");
}

function confirmAndRunReset(message) {
  const hasProgress = state.stage > 1 || state.party.length > 1 || state.bag.length > 0;
  if (hasProgress && !window.confirm(message)) return false;
  return true;
}

// Event Listeners
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

el.btnMode.addEventListener("click", () => {
  if (!confirmAndRunReset("게임 모드를 전환하면 현재 원정이 초기화됩니다. 전환할까요?")) return;
  state.mode = state.mode === "classic" ? "endless" : "classic";
  startNewRun();
});

el.btnAuto.addEventListener("click", () => {
  state.autoAdvance = !state.autoAdvance;
  updateHud();
  if (state.autoAdvance && state.phase === "prep") beginBattle();
});

el.btnStartBattle.addEventListener("click", beginBattle);
el.btnCookNow.addEventListener("click", cookNow);
el.btnShopReroll.addEventListener("click", rerollShop);
el.btnCancelInherit.addEventListener("click", () => el.inheritModal.classList.add("hidden"));
el.potSlot0.addEventListener("click", () => { state.potUids[0] = null; renderCookTab(); });
el.potSlot1.addEventListener("click", () => { state.potUids[1] = null; renderCookTab(); });

el.btnEventContinue.addEventListener("click", () => {
  el.eventModal.classList.add("hidden");
  enterPrepStage(state.stage);
});

el.btnSpeed.addEventListener("click", () => {
  state.speed = state.speed === 1 ? 2 : state.speed === 2 ? 3 : 1;
  el.btnSpeed.textContent = `⏩ ${state.speed}x`;
});

el.btnSound.addEventListener("click", () => {
  sfx.enabled = !sfx.enabled;
  el.btnSound.textContent = sfx.enabled ? "🔊" : "🔇";
});

el.btnReset.addEventListener("click", () => {
  if (!confirmAndRunReset(`현재 ${state.stage}F 원정 진행을 초기화하고 1F부터 새로 시작할까요?`)) return;
  startNewRun();
});
el.btnModalReset.addEventListener("click", startNewRun);

// Boot
if (loadRunState()) {
  enterPrepStage(state.stage);
  setLog(`💾 저장된 ${state.stage}F부터 이어서 시작합니다!`);
} else {
  startNewRun();
}
requestAnimationFrame(loop);
