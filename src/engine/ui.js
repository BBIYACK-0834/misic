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
function getRecipeResult(a, b, biomeId = state.biomeId) {
  if (!a || !b) return null;
  const idA = a.baseId || "";
  const idB = b.baseId || "";
  const rawA = INGREDIENTS[idA];
  const rawB = INGREDIENTS[idB];
  const cs = getBiomeCookStyle(biomeId);

  const sig = SIGNATURE_RECIPES.find((r) => {
    const p = r.pairIds;
    return (p[0] === idA && p[1] === idB) || (p[0] === idB && p[1] === idA);
  });

  let name = "";
  let baseRecipeName = "";
  let isSignature = false;
  let icon = "🍲";
  let hp = 0;
  let atk = 0;
  let def = 0;
  let spdDelta = 0;
  let critDelta = 0;
  let healPct = 0;
  let partyHealPct = 0;
  let shelfLife = 3;
  let preserveType = "warm";
  let basePrice = 34;
  let augment = null;
  let baseDesc = "";

  if (sig) {
    isSignature = true;
    baseRecipeName = sig.name;
    name = `${cs.prefix} ${sig.name}`;
    icon = sig.icon;
    hp = sig.hp || 0;
    atk = sig.atk || 0;
    def = sig.def || 0;
    spdDelta = sig.spdDelta || 0;
    critDelta = sig.critDelta || 0;
    healPct = sig.healPct || 0;
    partyHealPct = sig.partyHealPct || 0;
    shelfLife = sig.shelfLife === undefined ? null : sig.shelfLife;
    preserveType = sig.preserveType || (shelfLife == null ? "permanent" : "warm");
    basePrice = sig.basePrice || 64;
    augment = sig.augment ? { ...sig.augment } : null;
    baseDesc = sig.desc;
  } else {
    const [firstRaw, secondRaw] = idA <= idB ? [rawA, rawB] : [rawB, rawA];
    const r1 = firstRaw?.dishRoot || (idA <= idB ? a.name : b.name);
    const r2 = secondRaw?.dishRoot || (idA <= idB ? b.name : a.name);
    const rootPair = idA && idA === idB ? `더블 ${r1}` : `${r1}·${r2}`;

    const tags = [a.cat, b.cat].sort();
    const found = TAG_RECIPES.find((r) => {
      const s = [...r.pair].sort();
      return s[0] === tags[0] && s[1] === tags[1];
    });

    if (found) {
      baseRecipeName = found.name;
      name = `${cs.prefix} ${rootPair} ${found.styleForm || found.name}`;
      icon = found.icon;
      hp = (found.hp || 0) + Math.round(((rawA?.hp || 0) + (rawB?.hp || 0)) * 0.35);
      atk = (found.atk || 0) + Math.round(((rawA?.atk || 0) + (rawB?.atk || 0)) * 0.35);
      def = (found.def || 0) + Math.round(((rawA?.def || 0) + (rawB?.def || 0)) * 0.35);
      spdDelta = +((found.spdDelta || 0) + ((rawA?.spdDelta || 0) + (rawB?.spdDelta || 0)) * 0.35).toFixed(2);
      critDelta = +((found.critDelta || 0) + ((rawA?.critDelta || 0) + (rawB?.critDelta || 0)) * 0.35).toFixed(3);
      healPct = found.healPct || 0;
      partyHealPct = found.partyHealPct || 0;
      shelfLife = found.shelfLife === undefined ? null : found.shelfLife;
      preserveType = found.preserveType || (shelfLife == null ? "permanent" : "warm");
      basePrice = Math.round((found.basePrice || 42) + ((rawA?.basePrice || 14) + (rawB?.basePrice || 14)) * 0.25);
      augment = found.augment ? { ...found.augment } : null;
      baseDesc = `${found.desc} [재료 블렌드 반영]`;
    } else {
      baseRecipeName = GENERIC_STEW_NAME;
      name = `${cs.prefix} ${rootPair} 스튜`;
      icon = "🍲";
      hp = Math.max(12, Math.round(((rawA?.hp || a.hp || 0) + (rawB?.hp || b.hp || 0)) * 0.9));
      atk = Math.max(3, Math.round(((rawA?.atk || a.atk || 0) + (rawB?.atk || b.atk || 0)) * 0.9));
      def = Math.max(1, (rawA?.def || a.def || 0) + (rawB?.def || b.def || 0));
      spdDelta = +(((rawA?.spdDelta || 0) + (rawB?.spdDelta || 0)) * 0.4).toFixed(2);
      critDelta = +(((rawA?.critDelta || 0) + (rawB?.critDelta || 0)) * 0.4).toFixed(3);
      healPct = 0.25;
      shelfLife = 3;
      preserveType = "warm";
      basePrice = Math.max(30, Math.round(((rawA?.basePrice || 14) + (rawB?.basePrice || 14)) * 1.1));
      baseDesc = `🍲 창작 스튜(포만2): 먹은 헌터 HP 25% 회복 · 최대HP +${hp}, 공격 +${atk}, 방어 +${def}`;
    }
  }

  hp += cs.hp || 0;
  atk += cs.atk || 0;
  def += cs.def || 0;
  spdDelta = +(spdDelta + (cs.spdDelta || 0)).toFixed(2);
  critDelta = +(critDelta + (cs.critDelta || 0)).toFixed(3);
  if (cs.healPct) healPct = +(healPct + cs.healPct).toFixed(2);
  if (cs.priceMult) basePrice = Math.round(basePrice * cs.priceMult);

  if (cs.forcePermanent) {
    shelfLife = null;
    preserveType = "permanent";
  } else if (cs.forceAging) {
    preserveType = "aging";
    shelfLife = shelfLife == null ? 3 : Math.max(2, shelfLife + (cs.shelfDelta || 0));
  } else if (cs.shelfDelta && shelfLife != null) {
    shelfLife = Math.max(1, shelfLife + cs.shelfDelta);
  }

  return {
    name,
    baseRecipeName,
    isSignature,
    icon,
    hp,
    atk,
    def,
    spdDelta,
    critDelta,
    healPct,
    partyHealPct,
    shelfLife,
    preserveType,
    basePrice,
    augment,
    cookStyleLabel: cs.label,
    desc: `${baseDesc} · [📍${cs.label}: ${cs.desc}]`,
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
  state.discoveredDishes.add(recipe.baseRecipeName || recipe.name);
  localStorage.setItem(STORAGE_CODEX_KEY, JSON.stringify([...state.discoveredDishes]));
  state.discoveredCustomDishes.add(recipe.name);
  localStorage.setItem(STORAGE_CUSTOM_DISH_KEY, JSON.stringify([...state.discoveredCustomDishes]));

  const dishUid = addDishToBag(recipe, q.mult, q.label, tierMult);
  state.potUids = [null, null];
  state.selectedBagUid = dishUid;
  sfx.play("cook");
  saveRunState();
  const sigTag = recipe.isSignature ? "⭐ 시그니처 " : "";
  setLog(`🍳 ${sigTag}[${q.label} ${recipe.name}] 완성! (📍${recipe.cookStyleLabel})`);
  renderDeck();
}

function sellItem(uid) {
  const item = state.bag.find((x) => x.uid === uid);
  if (!item || item.isSpoiled || item.isMemorial) return;
  const hasOscar = state.party.some((p) => p.humanType === "oscar" && p.hp > 0);
  const price = Math.round(getSellPrice(item) * (hasOscar ? 1.15 : 1));
  consumeOneFromStack(uid);
  state.gold += price;
  if (!state.bag.some((x) => x.uid === state.selectedBagUid)) {
    state.selectedBagUid = state.bag.length ? state.bag[0].uid : null;
  }
  sfx.play("coin");
  saveRunState();
  updateHud();
  renderDeck();
  setLog(`💰 [${item.icon} ${item.name}]을(를) ${price}G에 판매했습니다!${hasOscar ? " [💰오스카 감정 +15%]" : ""}`);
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

  if (food.isMemorial) {
    member.maxHp = Math.max(40, member.maxHp + (food.hp || 0));
    member.hp = Math.min(member.maxHp, member.hp + Math.max(0, food.hp || 0));
    member.atk = Math.max(6, member.atk + (food.atk || 0));
    member.def = Math.max(0, member.def + (food.def || 0));
    member.spd = +Math.max(0.55, Math.min(2.4, member.spd + (food.spdDelta || 0))).toFixed(2);
    member.crit = +Math.max(0, Math.min(0.85, (member.crit || 0.05) + (food.critDelta || 0))).toFixed(3);
    member.foodHp = (member.foodHp || 0) + (food.hp || 0);
    member.foodAtk = (member.foodAtk || 0) + (food.atk || 0);
    member.foodDef = (member.foodDef || 0) + (food.def || 0);
    member.foodSpd = +((member.foodSpd || 0) + (food.spdDelta || 0)).toFixed(2);
    member.foodCrit = +((member.foodCrit || 0) + (food.critDelta || 0)).toFixed(3);
    consumeOneFromStack(foodUid);
    if (!state.bag.some((x) => x.uid === state.selectedBagUid)) state.selectedBagUid = state.bag.length ? state.bag[0].uid : null;
    sfx.play("cook");
    member.recoil = 1;
    state.floatTexts.push({ x: member.x, y: member.y - 58, text: "💎 유품 계승!", color: "#a5d8ff", life: 1.2 });
    setLog(`💎 ${member.name}이(가) [${food.name}]의 미식 유산을 흡수했습니다! (포만감 소모 0)`);
    saveRunState();
    renderDeck();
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
    if (member.humanType === "vera" || hasPassive(member, "antibody") || Math.random() < 0.4) {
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
  const hasClaire = state.party.some((p) => p.humanType === "claire" && p.hp > 0);
  const healMult = (trait.healMult || 1) * (hasClaire ? 1.25 : 1);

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
  } else if (member.humanType === "torin" && ((food.healPct || 0) > 0 || (food.partyHealPct || 0) > 0)) {
    defGain += 3;
    syn += " [🏛️방벽 DEF+3]";
  } else if (member.humanType === "yuna" && food.cat === "crisp") {
    spdGain = +(spdGain + 0.06).toFixed(2);
    syn += " [🎯아삭 SPD+0.06]";
  } else if (member.humanType === "gael" && food.cat === "rich") {
    atkGain += 5;
    syn += " [🔨풍미 ATK+5]";
  } else if (member.humanType === "vera" && food.cat === "ferment") {
    atkGain += 6;
    syn += " [🧪발효 ATK+6]";
  }
  if (member.humanType === "bram") {
    hpGain += 18;
    syn += " [💥HP+18]";
  }
  if (hasClaire && ((food.healPct || 0) > 0 || (food.partyHealPct || 0) > 0)) {
    syn += " [💚클레어 회복+25%]";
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
  state.party.push(instantiateHunter(hunterId, cell.col, cell.row, cost, true));
  state.shopCandidates = state.shopCandidates.filter((id) => id !== hunterId);
  sfx.play("cook");
  saveRunState();
  updateHud();
  renderDeck();
  const sMult = getHireFloorScale();
  const scaleTag = sMult > 1 ? ` · 층수 보정 ×${sMult.toFixed(2)}` : "";
  setLog(`🤝 [${tpl.name}]을(를) ${cost}G에 영입했습니다! (${state.party.length}/${MAX_PARTY_SIZE}명${scaleTag})`);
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
      card.addEventListener("click", () => executeInheritance(oldH.id, newHunterId, inheritCost));
    }
    el.inheritList.appendChild(card);
  });

  el.inheritModal.classList.remove("hidden");
}

function executeInheritance(oldHunterId, newHunterId, cost) {
  const idx = state.party.findIndex((p) => p.id === oldHunterId);
  if (idx === -1 || state.gold < cost) return;

  const oldH = state.party[idx];
  const inhHp = Math.round((oldH.foodHp || 0) * 0.5);
  const inhAtk = Math.round((oldH.foodAtk || 0) * 0.5);
  const inhDef = Math.round((oldH.foodDef || 0) * 0.5);
  const inhSpd = +((oldH.foodSpd || 0) * 0.5).toFixed(2);
  const inhCrit = +((oldH.foodCrit || 0) * 0.5).toFixed(3);
  const legacy = HUNTER_POOL[oldH.id]?.legacy;

  state.gold -= cost;
  const freshNew = instantiateHunter(newHunterId, oldH.gridCol, oldH.gridRow, cost, true);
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

  const carried = (oldH.passives || []).filter((p) => p.id.startsWith("leg_") || p.isPrismatic).slice(0, 3);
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
  el.codexCountBadge.textContent = `${state.discoveredDishes.size + state.discoveredResonances.size}/${TAG_RECIPES.length + SIGNATURE_RECIPES.length + 1 + LEGACY_RESONANCES.length}`;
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
          <div class="p-role" style="font-size:10px;">${p.targetLabel || p.role} · ${p.synergyTitle}</div>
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
      const expTag = item.isMemorial
        ? "💎유품"
        : item.isSpoiled
        ? "🤢도박"
        : item.isDish
        ? item.isPermanent
          ? isHealItem ? "💚영구" : "♾️영구"
          : peak ? "✨숙성!" : `${isHealItem ? "💚" : ""}⏳${item.freshness}`
        : peak ? "✨숙성!" : `⏳${item.freshness}`;
      const qtyTag = item.qty > 1 ? ` ×${item.qty}` : "";
      const expiring = !item.isPermanent && !item.isSpoiled && !item.isMemorial && !peak && item.freshness <= 1;
      btn.className = `qf-pill${item.isMemorial ? " memorial" : item.isDish ? " dish" : ""}${item.isSpoiled ? " spoiled" : ""}${expiring ? " expiring" : ""}${state.selectedBagUid === item.uid ? " selected" : ""}`;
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
  const totalSlots = Math.max(MAX_BAG_SLOTS, state.bag.length);
  for (let i = 0; i < totalSlots; i++) {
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
    const expiring = !item.isPermanent && !item.isSpoiled && !item.isMemorial && !peak && item.freshness <= 1;
    const isHealItem = (item.healPct || 0) > 0 || (item.partyHealPct || 0) > 0;
    const slotTag = item.isMemorial
      ? "💎유품"
      : item.isSpoiled
      ? "저주"
      : item.isDish
      ? item.isPermanent
        ? isHealItem ? "💚영구" : "♾️영구"
        : peak ? "✨숙성" : `${isHealItem ? "💚" : ""}⏳${item.freshness}`
      : peak ? "✨숙성" : `⏳${item.freshness}`;
    slot.className = `inv-slot${item.isMemorial ? " memorial" : item.isDish ? " dish" : ""}${item.isSpoiled ? " spoiled" : ""}${expiring ? " expiring" : ""}${state.selectedBagUid === item.uid ? " selected" : ""}`;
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
    const hasOscar = state.party.some((p) => p.humanType === "oscar" && p.hp > 0);
    const price = Math.round(getSellPrice(sel) * (hasOscar ? 1.15 : 1));
    const peak = isFermentPeak(sel);
    const expInfo = sel.isMemorial
      ? `<div class="detail-exp" style="color:#a5d8ff">💎 영구 유품 결정 (포만감 0 · 판매 불가 · 가방 한계 예외)</div>`
      : sel.isSpoiled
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

    const unsellable = sel.isSpoiled || sel.isMemorial;
    const sellLabel = sel.isMemorial
      ? "🚫 유품 결정은 판매 불가 (0G)"
      : sel.isSpoiled
      ? "🚫 상한 음식은 판매 불가 (0G)"
      : `💰 상점에 1개 팔기 (+${price}G${hasOscar ? " · 오스카+15%" : ""})`;

    el.bagDetailPanel.innerHTML = `
      <div class="detail-title">${sel.icon} ${sel.name}</div>
      ${expInfo}
      <div class="detail-desc">${sel.desc}</div>
      <button id="btn-sell-sel" class="sell-btn-sm" ${unsellable ? "disabled" : ""}>
        ${sellLabel}
      </button>
      <div class="detail-feed-btns" id="detail-feed-btns"></div>
    `;
    if (!unsellable) {
      document.getElementById("btn-sell-sel").addEventListener("click", () => sellItem(sel.uid));
    }
    const box = document.getElementById("detail-feed-btns");
    state.party.forEach((p) => {
      const b = document.createElement("button");
      b.className = "feed-btn-sm";
      b.textContent = sel.isMemorial
        ? `💎 ${p.name}에게 유품 계승 (포만감 소모 0)`
        : `🍽️ ${p.name} 먹이기 (포만 ${p.fullness}/${MAX_FULLNESS})`;
      b.addEventListener("click", () => feedMember(p.id, sel.uid));
      box.appendChild(b);
    });
  }
}

function renderCookTab() {
  el.potTitle.textContent = `🔥 구르메 냄비 (이번 스테이지 남은 요리: ${state.cooksLeftThisStage}회)`;
  const cs = getBiomeCookStyle();
  if (el.potTerroir) {
    el.potTerroir.innerHTML = `<strong>📍 ${BIOMES[state.biomeId]?.name || ""} 조리법: ${cs.label}</strong> · ${cs.desc}`;
  }
  const raws = state.bag.filter((x) => !x.isDish && !x.isSpoiled && !x.isMemorial);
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
    if (state.discoveredCustomDishes.has(res.name)) {
      el.potResultBox.innerHTML = `<strong>${res.icon} ${q.label} ${res.name}</strong><br>${res.desc}`;
    } else if (state.discoveredDishes.has(res.baseRecipeName)) {
      el.potResultBox.innerHTML = `<strong>❓ 미발견 지역 창작 요리 (${res.isSignature ? "⭐시그니처" : res.baseRecipeName} 계열)</strong><br>📍 ${res.cookStyleLabel} 적용 예정 · 직접 끓여 도감에 등록하세요!`;
    } else {
      el.potResultBox.innerHTML = `<strong>❓ 미지의 창작 요리 (${q.label} ???)</strong><br>📍 ${res.cookStyleLabel} 적용 · 재료 조합 × 지역 조리법으로 새로운 요리가 탄생합니다!`;
    }
    el.btnCookNow.disabled = false;
  } else {
    el.potResultBox.textContent = "생재료 2개를 넣어 현재 지역의 고유 조리법으로 창작 요리를 만드세요!";
    el.btnCookNow.disabled = true;
  }

  el.recipeList.innerHTML = "";
  const unlockedSigs = SIGNATURE_RECIPES.filter((r) => state.discoveredDishes.has(r.name));
  const unlockedTags = TAG_RECIPES.filter((r) => state.discoveredDishes.has(r.name));
  if (unlockedSigs.length === 0 && unlockedTags.length === 0) {
    el.recipeList.innerHTML = `<div class="muted" style="padding:14px;text-align:center;">발견한 요리 레시피가 아직 없습니다.</div>`;
  } else {
    unlockedSigs.forEach((r) => {
      const i0 = INGREDIENTS[r.pairIds[0]]?.name || r.pairIds[0];
      const i1 = INGREDIENTS[r.pairIds[1]]?.name || r.pairIds[1];
      const row = document.createElement("div");
      row.className = "recipe-row";
      row.innerHTML = `<div class="r-top">⭐ ${r.icon} ${r.name}</div><div class="r-need">${i0} + ${i1}</div>`;
      row.addEventListener("click", () => {
        if (state.cooksLeftThisStage <= 0) return;
        const m0 = state.bag.find((x) => !x.isDish && !x.isSpoiled && !x.isMemorial && x.baseId === r.pairIds[0]);
        const m1 = state.bag.find((x) => !x.isDish && !x.isSpoiled && !x.isMemorial && x.baseId === r.pairIds[1] && (x.uid !== (m0 && m0.uid) || x.qty >= 2));
        if (m0 && m1) {
          state.potUids = [m0.uid, m1.uid];
          renderCookTab();
        }
      });
      el.recipeList.appendChild(row);
    });
    unlockedTags.forEach((r) => {
      const row = document.createElement("div");
      row.className = "recipe-row";
      row.innerHTML = `<div class="r-top">${r.icon} ${r.name}</div><div class="r-need">[${TASTE_LABELS[r.pair[0]]}] + [${TASTE_LABELS[r.pair[1]]}]</div>`;
      row.addEventListener("click", () => {
        if (state.cooksLeftThisStage <= 0) return;
        const m0 = state.bag.find((x) => !x.isDish && !x.isSpoiled && !x.isMemorial && x.cat === r.pair[0]);
        const m1 = state.bag.find((x) => !x.isDish && !x.isSpoiled && !x.isMemorial && x.cat === r.pair[1] && (x.uid !== (m0 && m0.uid) || x.qty >= 2));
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
  const sMult = getHireFloorScale();
  el.btnShopReroll.textContent = state.freeRerollAvailable ? "🎲 무료 리롤 (4세트!)" : "🎲 리롤 (10G)";
  el.btnShopReroll.disabled = !state.freeRerollAvailable && state.gold < 10;

  el.shopCards.innerHTML = "";
  state.shopCandidates.forEach((id) => {
    const h = HUNTER_POOL[id];
    if (!h) return;
    const rLabel = h.rangeType === "melee" ? "근거리" : "원거리";
    const sHp = Math.round(h.hp * sMult);
    const sAtk = Math.round(h.atk * sMult);
    const sDef = Math.round(h.def * sMult);
    const scaleBadge = sMult > 1 ? ` (×${sMult.toFixed(2)})` : "";
    const card = document.createElement("div");
    card.className = "shop-card";
    card.innerHTML = `
      <div>
        <div class="shop-card-head">
          <div class="p-portrait">${getHumanPortraitSVG(h.humanType)}</div>
          <div>
            <div class="p-name">${h.name}<span class="range-pill ${h.rangeType}">${rLabel}</span></div>
            <div class="p-role">${h.role} · ${h.targetLabel || "전열 교전"}</div>
            <div class="muted" style="font-size:10px;">HP ${sHp} / ATK ${sAtk} / DEF ${sDef}${scaleBadge}</div>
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
    ...SIGNATURE_RECIPES.map((r) => {
      const pTag = r.shelfLife == null ? "♾️영구" : r.preserveType === "aging" ? `✨숙성 ⏳${r.shelfLife}` : `⏳${r.shelfLife}`;
      const i0 = INGREDIENTS[r.pairIds[0]]?.name || r.pairIds[0];
      const i1 = INGREDIENTS[r.pairIds[1]]?.name || r.pairIds[1];
      return {
        name: r.name,
        icon: `⭐${r.icon}`,
        pairText: `시그니처: ${i0} + ${i1} · ${pTag}`,
        desc: r.desc,
        isSig: true,
      };
    }),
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
    card.className = `codex-card ${unlocked ? "unlocked" : "locked"}${unlocked && entry.isSig ? " resonance" : ""}`;
    card.innerHTML = unlocked
      ? `<div class="cx-top">${entry.icon} ${entry.name}</div><div class="cx-pair">${entry.pairText}</div><div class="cx-desc">${entry.desc}</div>`
      : `<div class="cx-top">${entry.isSig ? "⭐ 미발견 시그니처 요리" : "❓ 미발견 요리"}</div><div class="cx-pair">${entry.isSig ? "특수 재료 쌍: ??? + ???" : "맛 태그: ??? + ???"}</div><div class="cx-desc">요리 탭에서 직접 조합해 발견하세요!</div>`;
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

  const customList = [...state.discoveredCustomDishes];
  const customCard = document.createElement("div");
  customCard.className = "codex-card unlocked";
  customCard.style.gridColumn = "1 / -1";
  customCard.innerHTML = `
    <div class="cx-top">📍 발견한 지역 창작 요리 (${customList.length}종)</div>
    <div class="cx-pair">22개 지형 조리법 × 재료 고유 조합으로 기록된 커스텀 요리 아카이브</div>
    <div class="cx-desc">${customList.length ? customList.slice(-16).reverse().join(" · ") : "아직 기록된 지역 창작 요리가 없습니다. 냄비에서 재료를 조합해 보세요!"}</div>
  `;
  el.codexGrid.appendChild(customCard);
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
