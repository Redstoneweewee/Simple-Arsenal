import { GameMode, ItemStack, ItemComponentTypes } from "@minecraft/server";
import { satest, spawnHolding, offhand, health, eq, FLOOR_Y } from "../lib.js";
import { GUNS, GUN_UP_RUN } from "../generated_guns.js";

// Holding a fresh gun initializes it and puts its default magazine in the offhand.
for (const [gun, mag] of Object.entries(GUNS)) {
    satest(`hold_${gun.split(":")[1]}_loads_default_magazine`, async (test) => {
        const sp = spawnHolding(test, gun);
        await test.idle(20);
        eq(offhand(sp)?.typeId, mag, "offhand item");
        eq(sp.getProperty("yes:has_offhand_magazine"), true, "yes:has_offhand_magazine");
        eq(sp.getProperty("yes:firearm_has_ammo"), true, "yes:firearm_has_ammo");
    });
}

// The client raises the gun while sprinting only if the definition says so (usesGunUpRun in packs/data/guns/*.json).
for (const gun of Object.keys(GUNS)) {
    satest(`gun_up_run_${gun.split(":")[1]}`, async (test) => {
        const sp = spawnHolding(test, gun);
        await test.idle(20);
        eq(sp.getProperty("yes:uses_gun_up_run"), GUN_UP_RUN[gun], "yes:uses_gun_up_run");
    });
}

// The client cannot see the view turn in first person, so the script sends how fast it does (TurnDetection.js). Also across the jump from 180 to -180.
satest("turn_speed_follows_the_view", async (test) => {
    const sp = spawnHolding(test, "yes:ak47");
    await test.idle(20);
    const turn = async (step) => {
        let most = 0;
        for (let i = 0; i < 30; i++) {
            sp.setRotation({ x: 0, y: ((sp.getRotation().y + step + 540) % 360 + 360) % 360 - 180 });
            await test.idle(1);
            const speed = sp.getProperty("yes:turn_speed");
            if (i > 3 && speed * step < 0) throw new Error(`turning by ${step} gave ${speed}`);
            if (Math.abs(speed) > Math.abs(most)) most = speed;
        }
        await test.idle(5);
        eq(sp.getProperty("yes:turn_speed"), 0, "turn_speed when the view is still");
        return most;
    };
    eq(await turn(9) > 0.3, true, "looking right");
    eq(await turn(-9) < -0.3, true, "looking left");
});

// Keep the server-side inputs to the raised run active past its 20-tick threshold.
// The resource pack's visual cadence is tested separately by anchor_animations/check.mjs.
satest("sprint_raised_run_and_stop", async (test) => {
    const sp = spawnHolding(test, "yes:m4a1");
    await test.idle(20);
    const start = sp.location.x;
    sp.move(1, 0, 1);
    sp.isSprinting = true;
    for (let tick = 1; tick <= 30; tick++) {
        await test.idle(1);
        eq(sp.isSprinting, true, "sprinting at tick " + tick);
        eq(sp.getProperty("yes:flavor"), 0, "idle animation during sprint");
        for (const flag of ["is_aiming", "is_reloading", "is_shooting"]) {
            eq(sp.getProperty("yes:" + flag), false, flag);
        }
    }
    if (sp.location.x - start < 4) throw new Error("simulated player did not run across the arena");
    sp.stopMoving();
    sp.isSprinting = false;
    await test.idle(5);
    eq(sp.isSprinting, false, "sprint ended");
});

// One shot from each gun class hits a husk 6 blocks away.
for (const gun of ["yes:awm", "yes:ak47", "yes:desert_eagle", "yes:remington870"]) {
    satest(`shoot_${gun.split(":")[1]}_damages_target`, async (test) => {
        const target = test.spawnWithoutBehaviors("minecraft:husk", { x: 10, y: FLOOR_Y + 1, z: 8 });
        const before = health(target);
        const sp = spawnHolding(test, gun, { x: 4, y: FLOOR_Y + 1, z: 8 });
        await test.idle(20);
        const t = test.relativeLocation(target.location); // test-spawned players take test-relative coordinates
        sp.lookAtLocation({ x: t.x, y: t.y + 1, z: t.z }); // body center; lookAtEntity aims low enough that spread can hit the floor
        await test.idle(5);
        sp.useItemInSlot(0);
        await test.idle(6);
        sp.stopUsingItem();
        await test.idle(4);
        test.assert(health(target) < before, `husk health ${health(target)} should be below ${before}`);
    }, { maxTicks: 120 });
}

// More damage than the target has health left: it dies, whether mob or player, also with several pellets at once.
for (const [gun, victim] of [["yes:awm", "mob"], ["yes:awm", "player"], ["yes:remington870", "mob"], ["yes:remington870", "player"], ["yes:ak47", "mob"]]) {
    satest(`shoot_${gun.split(":")[1]}_kills_${victim}`, async (test) => {
        const pos = { x: 7, y: FLOOR_Y + 1, z: 8 };
        const target = victim === "mob" ? test.spawnWithoutBehaviors("minecraft:husk", pos) : test.spawnSimulatedPlayer(pos, "victim", GameMode.Survival);
        const sp = spawnHolding(test, gun, { x: 4, y: FLOOR_Y + 1, z: 8 });
        await test.idle(70); // new players can't be hurt at first
        target.getComponent("minecraft:health").setCurrentValue(1);
        const t = test.relativeLocation(target.location);
        sp.lookAtLocation({ x: t.x, y: t.y + 1, z: t.z });
        await test.idle(5);
        sp.useItemInSlot(0);
        await test.idle(6);
        sp.stopUsingItem();
        await test.idle(4);
        eq(health(target), 0, "health after the shot");
    }, { maxTicks: 160 });
}

// Sneaking with a scoped gun sets yes:is_aiming, standing up clears it.
satest("sneak_aims_and_unaims_mk13", async (test) => {
    const sp = spawnHolding(test, "yes:mk13");
    await test.idle(20);
    sp.isSneaking = true;
    await test.idle(10);
    eq(sp.getProperty("yes:is_aiming"), true, "is_aiming while sneaking");
    sp.isSneaking = false;
    await test.idle(10);
    eq(sp.getProperty("yes:is_aiming"), false, "is_aiming after standing");
});

// 2-part equip blocks shooting until pull-out finishes and scales duration by gun class size.
satest("equip_blocks_shooting_and_scales_by_gun_size", async (test) => {
    const sp = spawnHolding(test, undefined);
    sp.setItem(new ItemStack("yes:desert_eagle", 1), 1, false);
    sp.setItem(new ItemStack("yes:awm", 1), 2, false);
    await test.idle(5);

    const equipTiming = () => {
        const packed = sp.getProperty("yes:equip_timing");
        return { holster: Math.floor(packed / 1000) / 100, draw: (packed % 1000) / 100 };
    };

    // Non-gun -> Desert Eagle (draw only: 0.3s = 6 ticks)
    sp.selectedSlotIndex = 1;
    await test.idle(1);
    test.assert(Math.abs(equipTiming().draw - 0.3) < 0.01, `pistol draw_duration ~0.3, got ${equipTiming().draw}`);
    eq(sp.getItemCooldown("yes:desert_eagle"), 0, "equip does not put gun on item cooldown so trigger holds buffer");
    sp.useItemInSlot(1);
    await test.idle(1);
    sp.stopUsingItem();
    eq(sp.getProperty("yes:is_shooting"), false, "cannot shoot while equipping pistol");
    const magBefore = offhand(sp);
    eq(magBefore.getComponent(ItemComponentTypes.Durability).damage, 0, "no shot fired during pistol equip");

    // Once pistol pull-out finishes (6 ticks), shooting works
    await test.idle(10);
    sp.useItemInSlot(1);
    await test.idle(4);
    sp.stopUsingItem();
    await test.idle(2);
    const magAfter = offhand(sp);
    eq(magAfter.getComponent(ItemComponentTypes.Durability).damage, 1, "pistol fires once pull-out finishes");

    // Gun -> Gun: Desert Eagle (holster 0.2s) -> AWM (draw 0.45s) = 13 ticks total
    sp.selectedSlotIndex = 2;
    await test.idle(1);
    test.assert(Math.abs(equipTiming().holster - 0.2) < 0.01, `outgoing pistol holster_duration ~0.2, got ${equipTiming().holster}`);
    test.assert(Math.abs(equipTiming().draw - 0.45) < 0.01, `incoming awm draw_duration ~0.45, got ${equipTiming().draw}`);
    eq(sp.getItemCooldown("yes:awm"), 0, "swap does not put AWM on item cooldown so trigger holds buffer");
    // At tick 11 the old timing would already have allowed this shot.
    await test.idle(10);
    sp.useItemInSlot(2);
    await test.idle(1);
    sp.stopUsingItem();
    eq(sp.getProperty("yes:is_shooting"), false, "cannot shoot AWM during pistol->awm holster+draw");
    eq(sp.getItemCooldown("yes:awm"), 0, "tapping AWM during swap does not trigger premature bolt cooldown");
    const awmMagBefore = offhand(sp);
    eq(awmMagBefore.getComponent(ItemComponentTypes.Durability).damage, 0, "no shot fired during awm equip");

    // After holster + draw completes, AWM fires cleanly and applies its bolt-action shot cooldown.
    await test.idle(14);
    sp.useItemInSlot(2);
    await test.idle(1);
    const shotCooldown = sp.getItemCooldown("yes:awm");
    test.assert(shotCooldown >= 10 && shotCooldown <= 12, `AWM bolt cooldown should apply on shot (~12 ticks), got ${shotCooldown}`);
    await test.idle(2);
    sp.stopUsingItem();
    await test.idle(2);
    const awmMagAfter = offhand(sp);
    eq(awmMagAfter.getComponent(ItemComponentTypes.Durability).damage, 1, "AWM fires once holster+draw finishes");

    // Gun -> non-gun: equip_timing carries AWM's 0.45s holster for visual put-away
    sp.selectedSlotIndex = 0;
    await test.idle(2);
    test.assert(Math.abs(equipTiming().holster - 0.45) < 0.01, `outgoing awm holster_duration ~0.45, got ${equipTiming().holster}`);
}, { maxTicks: 240 });

// Whoever keeps sneaking through a gun swap stays in the sights, with the new gun's own.
satest("aiming_goes_on_through_a_gun_swap", async (test) => {
    const sp = spawnHolding(test, "yes:ak47");
    sp.setItem(new ItemStack("yes:mk13", 1), 1, false);
    await test.idle(20);
    sp.isSneaking = true;
    await test.idle(10);
    eq(sp.getProperty("yes:is_aiming"), true, "is_aiming before the swap");
    sp.selectedSlotIndex = 1;
    for (let i = 0; i < 15; i++) {
        await test.idle(1);
        eq(sp.getProperty("yes:is_aiming"), true, `is_aiming ${i + 1} ticks into the swap`);
    }
    sp.isSneaking = false;
    await test.idle(10);
    eq(sp.getProperty("yes:is_aiming"), false, "is_aiming after standing");
});

// Semi-auto clicking fires directly on every delivered click, bumps yes:shot_seq once per shot and empties the magazine.
satest("shoot_semi_rapid_clicks_and_shot_seq", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    await test.idle(20);
    const seq0 = sp.getProperty("yes:shot_seq");
    for (let i = 0; i < 8; i++) {
        let accepted = false;
        for (let tries = 0; tries < 15 && !accepted; tries++) {
            accepted = sp.useItemInSlot(0);
            if (!accepted) { await test.idle(1); }
        }
        eq(accepted, true, `click ${i + 1} accepted by simulated player`);
        await test.idle(1);
        sp.stopUsingItem();
        eq(sp.getProperty("yes:shot_seq"), (seq0 + i + 1) % 64, `yes:shot_seq after click ${i + 1}`);
        await test.idle(1);
    }
    eq(sp.getProperty("yes:firearm_has_ammo"), false, "yes:firearm_has_ammo after the last round");
    eq(offhand(sp)?.typeId, "yes:pistol_magazine_8_empty", "offhand item");
});

// Automatic fire runs on the client RPM clock, so yes:shot_seq stays put.
satest("shoot_auto_does_not_bump_shot_seq", async (test) => {
    const sp = spawnHolding(test, "yes:m4a1");
    await test.idle(20);
    const seq0 = sp.getProperty("yes:shot_seq");
    sp.useItemInSlot(0);
    await test.idle(10);
    sp.stopUsingItem();
    await test.idle(2);
    const mag = offhand(sp);
    const damage = mag.getComponent(ItemComponentTypes.Durability).damage;
    test.assert(damage >= 6 && damage <= 10, `10 ticks at 960 RPM should fire ~8 rounds, got ${damage}`);
    eq(sp.getProperty("yes:shot_seq"), seq0, "yes:shot_seq during auto fire");
});

// A click released in the same tick still fires one real round, not a ghost animation without a bullet.
// The client never sees yes:is_shooting for it, so the round is signalled through yes:shot_seq like a semi-auto shot (animation and sound).
satest("shoot_auto_quick_tap_fires_bullet", async (test) => {
    const sp = spawnHolding(test, "yes:m4a1");
    await test.idle(20);
    const seq0 = sp.getProperty("yes:shot_seq");
    sp.useItemInSlot(0);
    sp.stopUsingItem();
    await test.idle(2);
    const mag = offhand(sp);
    eq(mag.getComponent(ItemComponentTypes.Durability).damage, 1, "rounds fired by a quick tap");
    eq(sp.getProperty("yes:is_shooting"), false, "yes:is_shooting after the tap");
    eq(sp.getProperty("yes:shot_seq"), (seq0 + 1) % 64, "yes:shot_seq after the tap");

    // Joining clears the dynamic properties, but the client still has the old value: the next shot has to count on from it.
    sp.setProperty("yes:shot_seq", 37);
    sp.setDynamicProperty("shot_seq", undefined);
    await test.idle(10);
    sp.useItemInSlot(0);
    sp.stopUsingItem();
    await test.idle(2);
    eq(sp.getProperty("yes:shot_seq"), 38, "yes:shot_seq after joining and one tap");
});

// Holding right-click during a gun swap automatically starts full-auto fire once the swap finishes.
satest("hold_trigger_during_swap_auto_fires_when_ready", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    sp.setItem(new ItemStack("yes:m4a1", 1), 1, false);
    await test.idle(20);

    // Swap Desert Eagle (holster 0.2s = 4t) -> M4A1 (draw 0.38s = 8t) = 12 ticks total
    sp.selectedSlotIndex = 1;
    await test.idle(2);
    sp.useItemInSlot(1);
    // Still mid-swap: must not fire yet
    await test.idle(6);
    eq(sp.getProperty("yes:is_shooting"), false, "must not fire while swap is still in progress");
    const magMid = offhand(sp);
    eq(magMid.getComponent(ItemComponentTypes.Durability).damage, 0, "0 rounds fired during swap");

    // Keep holding past swap completion -> M4A1 automatically starts full-auto spray
    await test.idle(14);
    eq(sp.getProperty("yes:is_shooting"), true, "auto fire starts once swap finishes");
    const magAfter = offhand(sp);
    const fired = magAfter.getComponent(ItemComponentTypes.Durability).damage;
    test.assert(fired >= 4, `expected continuous auto fire after swap, got ${fired} rounds`);

    sp.stopUsingItem();
    await test.idle(2);
    eq(sp.getProperty("yes:is_shooting"), false, "stops firing on release");
}, { maxTicks: 200 });

// Holding right-click during a swap with a semi-auto bolt-action gun fires exactly 1 shot when ready and applies bolt cooldown.
satest("hold_trigger_during_swap_semi_fires_once_when_ready", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    sp.setItem(new ItemStack("yes:awm", 1), 1, false);
    await test.idle(20);

    sp.selectedSlotIndex = 1;
    await test.idle(2);
    sp.useItemInSlot(1);
    await test.idle(8);
    const magMid = offhand(sp);
    eq(magMid.getComponent(ItemComponentTypes.Durability).damage, 0, "0 rounds fired during AWM swap");
    eq(sp.getItemCooldown("yes:awm"), 0, "no premature bolt cooldown while holding during swap");

    // Wait past swap completion AND past bolt cooldown while still holding -> must fire exactly once
    await test.idle(24);
    const magAfter = offhand(sp);
    eq(magAfter.getComponent(ItemComponentTypes.Durability).damage, 1, "semi-auto fires exactly 1 shot after swap");
    sp.stopUsingItem();
    await test.idle(2);
    eq(sp.getProperty("yes:is_shooting"), false, "is_shooting cleared on release");
}, { maxTicks: 200 });

// Releasing right-click before the swap finishes cancels the buffered trigger so no shot fires.
satest("tap_and_release_during_swap_does_not_fire", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    sp.setItem(new ItemStack("yes:ak47", 1), 1, false);
    await test.idle(20);

    sp.selectedSlotIndex = 1;
    await test.idle(2);
    sp.useItemInSlot(1);
    await test.idle(3);
    sp.stopUsingItem();
    await test.idle(20);
    eq(sp.getProperty("yes:is_shooting"), false, "must not fire after releasing before swap finished");
    const magAfter = offhand(sp);
    eq(magAfter.getComponent(ItemComponentTypes.Durability).damage, 0, "0 rounds fired");
}, { maxTicks: 200 });

// The stats are lore, because the popup above the hotbar shows the name but no lore.
satest("guns_have_stats_in_their_lore", async (test) => {
    const guns = Object.keys(GUNS);
    const sp = spawnHolding(test, guns[0]);
    const container = sp.getComponent("minecraft:inventory").container;
    guns.forEach((id, i) => { if (i > 0) { container.setItem(i, new ItemStack(id, 1)); } });
    await test.idle(30);
    guns.forEach((id, i) => {
        const item = container.getItem(i);
        const lore = item.getLore();
        for (const [line, label] of ["DPS", "Body DMG", "Head DMG", "Accuracy", "Control"].entries()) {
            test.assert(lore[line]?.includes(label) ?? false, `${id}: line ${line} of the lore should have ${label}: ${lore[line]}`);
        }
        eq((item.nameTag ?? "\n").includes("\n"), false, `${id}: the name is one line: ${item.nameTag}`);
    });
    test.assert(container.getItem(0).getLore()[5]?.includes("-round magazine") ?? false, "a gun that was held shows its magazine");
}, { maxTicks: 200 });
