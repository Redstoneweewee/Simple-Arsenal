import { ItemStack, EntityComponentTypes, EquipmentSlot, ItemComponentTypes } from "@minecraft/server";
import { satest, spawnHolding, offhand, eq, FLOOR_Y } from "../lib.js";
import { GUNS, SWAP_SPEED } from "../generated_guns.js";

function countInInventory(player, typeId) {
    const c = player.getComponent(EntityComponentTypes.Inventory).container;
    let n = 0;
    for (let i = 0; i < c.size; i++) { const it = c.getItem(i); if (it?.typeId === typeId) { n += it.amount; } }
    return n;
}

async function clickFire(test, sp, times, gap = 14) {
    for (let i = 0; i < times; i++) {
        sp.useItemInSlot(0);
        await test.idle(2);
        sp.stopUsingItem();
        await test.idle(gap); // semi-auto guns ignore clicks until the shot animation ends
    }
}

/** Click until the offhand magazine is empty; returns the number of clicks it took. */
async function fireUntilEmpty(test, sp, maxClicks) {
    for (let i = 1; i <= maxClicks; i++) {
        await clickFire(test, sp, 1);
        if (offhand(sp)?.typeId?.endsWith("_empty")) { return i; }
    }
    throw new Error(`magazine not empty after ${maxClicks} clicks (offhand ${offhand(sp)?.typeId})`);
}

// Firing all 8 rounds empties the offhand magazine and automatically reloads from a spare without needing another trigger pull.
satest("desert_eagle_empties_then_auto_reloads_from_spare", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    sp.setItem(new ItemStack("yes:pistol_magazine_8", 1), 1, false);
    await test.idle(20);
    sp.lookAtBlock({ x: 3, y: FLOOR_Y + 1, z: 15 });
    await clickFire(test, sp, 7);
    // 8th round empties the magazine; check right after the shot before the 5-tick auto-reload kicks in.
    sp.useItemInSlot(0);
    await test.idle(2);
    sp.stopUsingItem();
    eq(offhand(sp)?.typeId, "yes:pistol_magazine_8_empty", "offhand immediately after 8th round");
    eq(sp.getProperty("yes:firearm_has_ammo"), false, "yes:firearm_has_ammo when empty");

    // Auto-reload triggers automatically ~5 ticks after emptying (no extra trigger pull).
    let sawReloading = false;
    for (let i = 0; i < 15; i++) {
        if (sp.getProperty("yes:is_reloading")) { sawReloading = true; break; }
        await test.idle(1);
    }
    eq(sawReloading, true, "auto-reload should start automatically after emptying with a spare magazine");
    await test.idle(80);                    // reload swap is 30 ticks + cock 8; leave plenty of slack
    const mag = offhand(sp);
    eq(mag?.typeId, "yes:pistol_magazine_8", "offhand after auto-reload");
    eq(sp.getProperty("yes:firearm_has_ammo"), true, "yes:firearm_has_ammo after auto-reload");
    eq(sp.getProperty("yes:is_shooting"), false, "yes:is_shooting after auto-reload");
    const d = mag.getComponent(ItemComponentTypes.Durability);
    eq(d.damage, 0, "desert eagle must not fire an extra round after auto-reload");
    eq(countInInventory(sp, "yes:pistol_magazine_8"), 0, "spare full magazines left in inventory");
}, { maxTicks: 500 });

// Emptying a gun with no spare magazine in inventory must not start reloading.
satest("desert_eagle_empties_without_spare_does_not_auto_reload", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    await test.idle(20);
    sp.lookAtBlock({ x: 3, y: FLOOR_Y + 1, z: 15 });
    const clicks = await fireUntilEmpty(test, sp, 12);
    eq(clicks, 8, "clicks needed to empty");
    await test.idle(15);
    eq(sp.getProperty("yes:is_reloading"), false, "must not auto-reload when no spare magazine exists");
    eq(offhand(sp)?.typeId, "yes:pistol_magazine_8_empty", "offhand stays empty");
}, { maxTicks: 400 });

// Pulling the trigger of an empty gun while aiming: two flinches that leave the aim alone, then a look into the chamber that takes the gun out of it and brings it back.
satest("empty_gun_reacts_while_aiming", async (test) => {
    const FLINCH = 2, CHECK = 3, sp = spawnHolding(test, "yes:desert_eagle"), flavor = () => sp.getProperty("yes:flavor"), aiming = () => sp.getProperty("yes:is_aiming");
    await test.idle(20);
    sp.lookAtBlock({ x: 3, y: FLOOR_Y + 1, z: 15 });
    await fireUntilEmpty(test, sp, 12);
    sp.isSneaking = true;
    await test.idle(30);
    eq(aiming(), true, "is_aiming with an empty gun");
    for (let pull = 1; pull <= 2; pull++) {
        await clickFire(test, sp, 1, 3);
        eq(flavor(), FLINCH, `yes:flavor after pull ${pull}`);
        for (let i = 0; i < 25; i++) { eq(aiming(), true, `is_aiming during flinch ${pull}`); await test.idle(1); }
        eq(flavor(), 0, `yes:flavor when flinch ${pull} is over`);
    }
    await clickFire(test, sp, 1, 4);
    eq(flavor(), CHECK, "yes:flavor after pull 3");
    let ticks = 0;
    for (; flavor() === CHECK && ticks < 100; ticks++) { if (ticks > 1) { eq(aiming(), false, `is_aiming ${ticks} ticks into the look into the chamber`); } await test.idle(1); }
    if (ticks < 40 || ticks > 60) { throw new Error(`the look into the chamber took ${ticks} ticks`); }
    await test.idle(3);
    eq(aiming(), true, "is_aiming when the look into the chamber is over");
}, { maxTicks: 500 });

// Every pull shows in the same tick, also during the flinch before it, and aiming again ends the look into the chamber.
satest("empty_gun_reacts_at_once_and_aiming_again_ends_the_look", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle"), flavor = () => sp.getProperty("yes:flavor"), aiming = () => sp.getProperty("yes:is_aiming");
    await test.idle(20);
    sp.lookAtBlock({ x: 3, y: FLOOR_Y + 1, z: 15 });
    await fireUntilEmpty(test, sp, 12);
    sp.isSneaking = true;
    await test.idle(30);
    for (const value of [2, 9, 3]) { // flinch, the same flinch again, look into the chamber
        sp.useItemInSlot(0);
        await test.idle(1);
        eq(flavor(), value, "yes:flavor one tick after the pull");
        await test.idle(1);
        sp.stopUsingItem();
        await test.idle(8); // still during the flinch, which takes 12 ticks; the game ignores faster clicks
    }
    await test.idle(10);
    eq(aiming(), false, "is_aiming while still sneaking since before the look into the chamber");
    sp.isSneaking = false;
    await test.idle(5);
    eq(flavor(), 3, "yes:flavor after letting go of the aim");
    sp.isSneaking = true;
    await test.idle(3);
    eq(flavor(), 0, "yes:flavor after aiming again");
    eq(aiming(), true, "is_aiming after aiming again");
}, { maxTicks: 400 });

// A left click with an empty gun: inspects it if there is nothing to load, and reloads if there is.
for (const gun of ["desert_eagle", "hk417", "remington870"]) { // a magazine, an ability on the left click, loose shells
    satest(`left_click_inspects_empty_gun_${gun}`, async (test) => {
        const INSPECT = 1, sp = spawnHolding(test, `yes:${gun}`), flavor = () => sp.getProperty("yes:flavor"), click = () => sp.runCommand("scriptevent yes:firearm_left_click");
        await test.idle(30);
        const loaded = offhand(sp).typeId;
        if (gun === "remington870") { sp.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand); }
        else { sp.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand, new ItemStack(`${loaded}_empty`)); }
        await test.idle(20);
        click();
        await test.idle(2);
        eq(flavor(), INSPECT, "yes:flavor after a left click without ammo");
        eq(sp.getProperty("yes:is_reloading"), false, "is_reloading without ammo");
        sp.setItem(new ItemStack(loaded, 1), 1, false);
        await test.idle(2);
        click();
        await test.idle(4);
        eq(sp.getProperty("yes:is_reloading"), true, "is_reloading with a spare magazine");
        eq(flavor(), 0, "yes:flavor while reloading");
    }, { maxTicks: 200 });
}

// With a spare magazine the pull reloads: no flinch before it.
satest("empty_gun_with_spare_reloads_without_flinch", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    await test.idle(20);
    sp.lookAtBlock({ x: 3, y: FLOOR_Y + 1, z: 15 });
    await fireUntilEmpty(test, sp, 12);
    await test.idle(20);
    sp.setItem(new ItemStack("yes:pistol_magazine_8", 1), 1, false);
    await test.idle(2);
    sp.useItemInSlot(0);
    for (let i = 0; i < 6; i++) { await test.idle(1); eq(sp.getProperty("yes:flavor"), 0, `yes:flavor ${i + 1} ticks after the pull`); }
    sp.stopUsingItem();
    eq(sp.getProperty("yes:is_reloading"), true, "is_reloading");
}, { maxTicks: 400 });

// Emptying a full-auto gun (holding or tapping trigger) auto-reloads and must not keep firing once reload finishes.
satest("short_tap_reload_does_not_autofire_after_reload", async (test) => {
    const sp = spawnHolding(test, "yes:ak47");
    sp.setItem(new ItemStack("yes:ar_magazine_30", 1), 1, false);
    await test.idle(20);
    // Drain the magazine in full auto until empty, then release right-click.
    sp.useItemInSlot(0);
    for (let i = 0; i < 120; i++) {
        await test.idle(1);
        if (offhand(sp)?.typeId === "yes:ar_magazine_30_empty") { break; }
    }
    sp.stopUsingItem();
    eq(offhand(sp)?.typeId, "yes:ar_magazine_30_empty", "offhand emptied");
    eq(sp.getProperty("yes:firearm_has_ammo"), false, "firearm_has_ammo when empty");

    // Auto-reload should kick in automatically; also send a 1-tick short tap during/before reload.
    await test.idle(2);
    sp.useItemInSlot(0);
    await test.idle(1);
    sp.stopUsingItem();
    await test.idle(80); // swap 32 + cock 8 = 40 ticks + plenty of slack
    const mag = offhand(sp);
    eq(mag?.typeId, "yes:ar_magazine_30", "offhand after reload");
    eq(sp.getProperty("yes:firearm_has_ammo"), true, "firearm_has_ammo after reload");
    eq(sp.getProperty("yes:is_shooting"), false, "is_shooting stays false after reload");
    const d = mag.getComponent(ItemComponentTypes.Durability);
    eq(d.damage, 0, "ak47 must not fire after reload finishes");
}, { maxTicks: 400 });

// Keeping right-click held while draining a full-auto magazine resumes firing automatically once auto-reload finishes.
satest("hold_trigger_through_auto_reload_resumes_auto_fire", async (test) => {
    const sp = spawnHolding(test, "yes:ak47");
    sp.setItem(new ItemStack("yes:ar_magazine_30", 1), 1, false);
    await test.idle(20);

    // Hold right-click continuously through emptying the magazine and the entire auto-reload.
    sp.useItemInSlot(0);
    let sawReloading = false;
    for (let i = 0; i < 120; i++) {
        await test.idle(1);
        if (sp.getProperty("yes:is_reloading")) { sawReloading = true; break; }
    }
    eq(sawReloading, true, "auto-reload started while holding trigger");

    // Wait for reload to finish while still holding right-click.
    for (let i = 0; i < 80 && sp.getProperty("yes:is_reloading"); i++) {
        await test.idle(1);
    }
    eq(sp.getProperty("yes:is_reloading"), false, "reload finished");
    await test.idle(10);
    eq(sp.getProperty("yes:is_shooting"), true, "full-auto resumed automatically after reload");
    const magAfter = offhand(sp);
    const fired = magAfter.getComponent(ItemComponentTypes.Durability).damage;
    test.assert(fired >= 3, `expected auto fire to resume after reload, got ${fired} rounds`);

    sp.stopUsingItem();
    await test.idle(2);
    eq(sp.getProperty("yes:is_shooting"), false, "stops firing on release");
}, { maxTicks: 400 });

// Changing the gun item just when the player lets go makes the server drop the release (only with a real client, simulated players always
// report it), and the gun fires by itself after the reload. So the item has to stay the same until the trigger has been quiet for a moment.
satest("gun_item_is_not_changed_while_trigger_is_held", async (test) => {
    const sp = spawnHolding(test, "yes:ak47");
    const slot = sp.getComponent("minecraft:inventory").container.getSlot(0);
    await test.idle(25);
    sp.useItemInSlot(0); // empty the magazine without a spare one in the inventory
    const textOf = () => [slot.nameTag, ...slot.getLore()].join("\n");
    const text = textOf();
    let changed = 0;
    for (let i = 0; i < 200 && offhand(sp)?.typeId !== "yes:ar_magazine_30_empty"; i++) { await test.idle(1); if (textOf() !== text) { changed++; } }
    eq(offhand(sp)?.typeId, "yes:ar_magazine_30_empty", "magazine ran dry");
    for (let i = 0; i < 20; i++) { await test.idle(1); if (textOf() !== text) { changed++; } }
    eq(changed, 0, "ticks with another name or lore while held");
    sp.stopUsingItem();
    await test.idle(5);
    eq(textOf(), text, "name and lore right after the release");
    await test.idle(15);
    eq(textOf().includes("Empty"), true, `lore after a moment says it is empty: ${textOf()}`);
}, { maxTicks: 400 });

// What was not saved on the item yet has to survive switching to another slot and back
satest("switching_away_with_trigger_held_keeps_the_empty_magazine", async (test) => {
    const sp = spawnHolding(test, "yes:ak47");
    const slot = sp.getComponent("minecraft:inventory").container.getSlot(0);
    await test.idle(25);
    sp.useItemInSlot(0);
    for (let i = 0; i < 200 && offhand(sp)?.typeId !== "yes:ar_magazine_30_empty"; i++) { await test.idle(1); }
    sp.selectedSlotIndex = 3;
    await test.idle(20);
    eq(offhand(sp)?.typeId, undefined, "offhand is cleared");
    eq(slot.getLore().join().includes("Empty"), true, `saved after switching away: ${slot.getLore().join()}`);
    sp.selectedSlotIndex = 0;
    await test.idle(25);
    eq(offhand(sp)?.typeId, "yes:ar_magazine_30_empty", "empty magazine is back");
    sp.stopUsingItem();
}, { maxTicks: 400 });

// Pressing and holding right-click partway through a reload on a semi-auto gun fires exactly 1 shot when reload finishes.
satest("hold_trigger_during_reload_semi_fires_once_when_ready", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    sp.setItem(new ItemStack("yes:pistol_magazine_8", 1), 1, false);
    await test.idle(20);
    sp.lookAtBlock({ x: 3, y: FLOOR_Y + 1, z: 15 });
    await clickFire(test, sp, 7);
    // Fire the 8th round and release right away so auto-reload kicks in cleanly.
    sp.useItemInSlot(0);
    await test.idle(2);
    sp.stopUsingItem();

    // Wait for auto-reload to start, then press and hold right-click mid-reload.
    let sawReloading = false;
    for (let i = 0; i < 15; i++) {
        if (sp.getProperty("yes:is_reloading")) { sawReloading = true; break; }
        await test.idle(1);
    }
    eq(sawReloading, true, "auto-reload started");
    await test.idle(5);
    sp.useItemInSlot(0);

    // Must not fire while still reloading.
    await test.idle(5);
    eq(sp.getProperty("yes:is_reloading"), true, "still reloading");
    eq(sp.getProperty("yes:is_shooting"), false, "must not shoot during reload");

    // Wait until reload completes + extra ticks while still holding -> must fire exactly 1 round.
    for (let i = 0; i < 80 && sp.getProperty("yes:is_reloading"); i++) {
        await test.idle(1);
    }
    eq(sp.getProperty("yes:is_reloading"), false, "reload finished");
    await test.idle(12);
    const magAfter = offhand(sp);
    eq(magAfter.getComponent(ItemComponentTypes.Durability).damage, 1, "semi-auto fires exactly 1 round after reload");

    sp.stopUsingItem();
    await test.idle(2);
    eq(sp.getProperty("yes:is_shooting"), false, "is_shooting cleared on release");
}, { maxTicks: 500 });

// A gun always swaps its magazine with its own animation, stretched to its reload time, however much is left in the old magazine.
for (const [gun, size] of [["yes:ak47", 30], ["yes:hk417", 15], ["yes:p90", 50], ["yes:desert_eagle", 8]]) {
    satest(`reload_animation_fits_reload_time_${gun.split(":")[1]}`, async (test) => {
        const sp = spawnHolding(test, gun);
        await test.idle(20);
        for (const rounds of [Math.floor(size / 6), size]) {
            const next = new ItemStack(GUNS[gun], 1);
            next.getComponent(ItemComponentTypes.Durability).damage = size - rounds;
            sp.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand, next);
            for (let k = 0; k < 15 && !sp.getProperty("yes:is_reloading"); k++) { await test.idle(1); }
            eq(sp.getProperty("yes:is_reloading"), true, "reload started");
            const speed = sp.getProperty("yes:reload_normal_animation_multiplier");
            test.assert(Math.abs(speed - SWAP_SPEED[gun]) < 0.01, `speed ${speed}, expected ${SWAP_SPEED[gun]}`);
            for (let k = 0; k < 80 && sp.getProperty("yes:is_reloading"); k++) { await test.idle(1); }
            eq(sp.getProperty("yes:is_reloading"), false, "reload finished");
        }
    }, { maxTicks: 400 });
}

// Using an empty magazine with bullets in the inventory loads up to 5 rounds into it.
satest("empty_magazine_loads_bullets", async (test) => {
    const sp = spawnHolding(test, "yes:pistol_magazine_8_empty");
    sp.setItem(new ItemStack("yes:bullet", 20), 1, false);
    await test.idle(10);
    sp.useItemInSlot(0);
    await test.idle(4);
    sp.stopUsingItem();
    await test.idle(4);
    const held = sp.getComponent(EntityComponentTypes.Inventory).container.getItem(0);
    eq(held?.typeId, "yes:pistol_magazine_8", "held magazine after loading");
    const d = held.getComponent(ItemComponentTypes.Durability);
    eq(d.maxDurability - d.damage, 5, "rounds in magazine");
    eq(countInInventory(sp, "yes:bullet"), 15, "bullets left");
});

// Taking the magazine out of the offhand leaves the gun dry at once (the client locks the slide open by these properties),
// and putting one back reloads without a swap.
for (const [gun, magazine] of [["yes:desert_eagle", "yes:pistol_magazine_8"], ["yes:ak47", "yes:ar_magazine_30"], ["yes:p90", "yes:p90_magazine_50"]]) {
    satest(`magazine_state_${gun.split(":")[1]}`, async (test) => {
        const sp = spawnHolding(test, gun);
        const state = () => ["has_offhand_magazine", "firearm_has_ammo", "should_cock_on_reload", "is_reloading"].map((p) => +sp.getProperty(`yes:${p}`)).join("");
        const setOffhand = (item) => sp.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand, item);
        await test.idle(20);
        eq(state(), "1100", "loaded (magazine, ammo, cock, reloading)");
        setOffhand(undefined);
        await test.idle(2);
        eq(state(), "0010", "magazine taken out");
        setOffhand(new ItemStack(magazine, 1));
        await test.idle(5);
        eq(state(), "0011", "new magazine on its way in");
        let cocked = false;
        for (let i = 0; i < 80 && sp.getProperty("yes:is_reloading"); i++) { cocked ||= sp.getProperty("yes:should_start_cock"); await test.idle(1); }
        eq(cocked, true, "cocked at the end");
        eq(state(), "1100", "reloaded");
    }, { maxTicks: 200 });
}

// Shotgun batches no longer exist: old ones turn into the shells that were left in them.
satest("deprecated_shotgun_batches_become_shells", async (test) => {
    const sp = spawnHolding(test, undefined);
    await test.idle(15); // past the search right after joining
    const used = new ItemStack("yes:shotgun_magazine_6", 1);
    used.getComponent(ItemComponentTypes.Durability).damage = 4;
    sp.setItem(new ItemStack("yes:shotgun_magazine_6", 3), 1, false);
    sp.setItem(used, 12, false);
    sp.setItem(new ItemStack("yes:shotgun_magazine_6_empty", 2), 20, false);
    sp.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand, new ItemStack("yes:shotgun_magazine_6", 10));
    await test.idle(12);
    eq(countInInventory(sp, "yes:shotgun_shell"), 3 * 6 + 2, "shells in the inventory");
    eq(countInInventory(sp, "yes:shotgun_magazine_6") + countInInventory(sp, "yes:shotgun_magazine_6_empty"), 0, "batches left");
    eq(`${offhand(sp)?.amount} ${offhand(sp)?.typeId}`, "60 yes:shotgun_shell", "offhand");
});

// The last line of the lore names the magazine in the gun
satest("lore_names_the_magazine", async (test) => {
    const lineOf = (sp) => sp.getComponent("minecraft:inventory").container.getItem(0).getLore()[5]?.replace(/§./g, "").slice(2);
    const ak = spawnHolding(test, "yes:ak47");
    const shotgun = spawnHolding(test, "yes:remington870", { x: 6, y: FLOOR_Y + 1, z: 8 }, "shotgun");
    await test.idle(30);
    eq(lineOf(ak), "30-round magazine", "ak47 when it is new");
    eq(lineOf(shotgun), "Shotgun shells", "remington870 when it is new");
    ak.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand, new ItemStack("yes:ar_magazine_50", 1));
    await test.idle(100);
    eq(lineOf(ak), "50-round magazine", "ak47 after a bigger magazine");
    ak.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand, new ItemStack("yes:ar_magazine_30_empty", 1));
    await test.idle(30);
    eq(lineOf(ak), "Empty 30-round magazine", "ak47 after an empty magazine");
    ak.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand, undefined);
    await test.idle(30);
    eq(lineOf(ak), "No magazine", "ak47 without a magazine");
}, { maxTicks: 400 });

/** All rounds in the inventory and the offhand, in magazines with durability */
function roundsOf(player) {
    const c = player.getComponent(EntityComponentTypes.Inventory).container;
    const items = [offhand(player)];
    for (let i = 0; i < c.size; i++) { items.push(c.getItem(i)); }
    return items.reduce((sum, item) => {
        const d = item?.getComponent(ItemComponentTypes.Durability);
        return item?.typeId.includes("_magazine_") && d ? sum + item.amount * (d.maxDurability - d.damage) : sum;
    }, 0);
}

// A reload takes one magazine, however the magazines are spread over the inventory
satest("reload_takes_one_magazine_from_a_stack", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    const container = sp.getComponent(EntityComponentTypes.Inventory).container;
    const layouts = { "a stack": { 1: 4 }, "a stack and a single one": { 1: 4, 20: 1 }, "two stacks": { 1: 3, 20: 2 }, "single ones": { 1: 1, 2: 1, 20: 1 } };
    await test.idle(25);
    for (const [name, layout] of Object.entries(layouts)) {
        for (let i = 1; i < container.size; i++) { container.setItem(i, undefined); }
        const used = new ItemStack("yes:pistol_magazine_8", 1);
        used.getComponent(ItemComponentTypes.Durability).damage = 7;
        sp.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand, used);
        await test.idle(80);
        for (let i = 1; i < container.size; i++) { container.setItem(i, undefined); } // what the swap gave back
        for (const [slot, amount] of Object.entries(layout)) { container.setItem(Number(slot), new ItemStack("yes:pistol_magazine_8", amount)); }
        const before = roundsOf(sp);
        await clickFire(test, sp, 1); // the last round, so it reloads by itself
        await test.idle(100);
        eq(offhand(sp)?.amount, 1, `${name}: magazines in the offhand`);
        eq(roundsOf(sp), before - 1, `${name}: rounds after one shot and a reload`);
    }
}, { maxTicks: 1600 });

// Putting the gun away during a reload gives the new magazine back, once
satest("cancelled_reload_from_a_stack_keeps_every_magazine", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    sp.setItem(new ItemStack("yes:pistol_magazine_8", 4), 1, false);
    await test.idle(25);
    const used = new ItemStack("yes:pistol_magazine_8", 1);
    used.getComponent(ItemComponentTypes.Durability).damage = 7;
    sp.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand, used);
    await test.idle(80);
    const full = countInInventory(sp, "yes:pistol_magazine_8");
    sp.useItemInSlot(0); // the last round, so it reloads by itself
    await test.idle(2);
    sp.stopUsingItem();
    for (let i = 0; i < 30 && !sp.getProperty("yes:is_reloading"); i++) { await test.idle(1); }
    eq(sp.getProperty("yes:is_reloading"), true, "reload started");
    await test.idle(5);
    sp.selectedSlotIndex = 5;
    await test.idle(30);
    eq(countInInventory(sp, "yes:pistol_magazine_8"), full, "full magazines after the cancelled reload");
}, { maxTicks: 700 });

// ---- No magazine or shell may be made or lost, whatever the player does with the offhand during a reload

/** Every magazine and shell in the inventory and the offhand (and the others), e.g. "ar_magazine_30:12 x1, ar_magazine_50:30 x2" */
function ammoOf(player, others = []) {
    const c = player.getComponent(EntityComponentTypes.Inventory).container;
    const items = [offhand(player), ...others], found = {};
    for (let i = 0; i < c.size; i++) { items.push(c.getItem(i)); }
    for (const item of items) {
        if (!item || !/_magazine_|shotgun_shell/.test(item.typeId)) { continue; }
        const d = item.getComponent(ItemComponentTypes.Durability);
        const key = item.typeId.slice(4) + (d ? `:${d.maxDurability - d.damage}` : "");
        found[key] = (found[key] ?? 0) + item.amount;
    }
    return Object.keys(found).sort().map((key) => `${key} x${found[key]}`).join(", ");
}

function magazineWith(typeId, rounds) {
    const item = new ItemStack(typeId, 1), d = item.getComponent(ItemComponentTypes.Durability);
    d.damage = d.maxDurability - rounds;
    return item;
}

const inventoryOf = (sp) => sp.getComponent(EntityComponentTypes.Inventory).container;
const setOffhand = (sp, item) => sp.getComponent(EntityComponentTypes.Equippable).setEquipment(EquipmentSlot.Offhand, item);

/** What the player does in the inventory: the magazine in the slot and the one in the offhand change places */
function swapWithOffhand(sp, slot) {
    const inOffhand = offhand(sp), c = inventoryOf(sp);
    setOffhand(sp, c.getItem(slot));
    c.setItem(slot, inOffhand);
}

async function untilReloading(test, sp, reloading = true) {
    for (let i = 0; i < 200 && sp.getProperty("yes:is_reloading") !== reloading; i++) { await test.idle(1); }
    eq(sp.getProperty("yes:is_reloading"), reloading, "is_reloading");
}

/** Until nothing happens any more, with the gun in hand, so that its magazine is in the offhand and counts */
async function settle(test, sp) {
    sp.selectedSlotIndex = 0;
    await test.idle(20);
    for (let i = 0, quiet = 0; i < 300 && quiet < 10; i++) { quiet = sp.getProperty("yes:is_reloading") ? 0 : quiet + 1; await test.idle(1); }
}

/** A gun with a used magazine and some more in the inventory, all of them different */
async function gunWithMagazines(test, gun, inGun, inInventory) {
    const sp = spawnHolding(test, gun);
    await test.idle(25);
    setOffhand(sp, inGun);
    await settle(test, sp);
    for (let i = 1; i < 36; i++) { inventoryOf(sp).setItem(i, undefined); }
    inInventory.forEach((item, i) => inventoryOf(sp).setItem(i + 1, item));
    return sp;
}

const AR30 = "yes:ar_magazine_30", AR50 = "yes:ar_magazine_50";

satest("ammo_kept_swap_to_another_size_with_the_same_rounds", async (test) => {
    const sp = await gunWithMagazines(test, "yes:ak47", magazineWith(AR30, 20), [magazineWith(AR50, 20)]);
    const before = ammoOf(sp);
    swapWithOffhand(sp, 1);
    await untilReloading(test, sp);
    await settle(test, sp);
    eq(ammoOf(sp), before, "magazines after the swap");
    eq(offhand(sp)?.typeId, AR50, "offhand after the swap");
}, { maxTicks: 900 });

satest("ammo_kept_swap_by_hand", async (test) => {
    const sp = await gunWithMagazines(test, "yes:ak47", magazineWith(AR30, 20), [magazineWith(AR30, 25)]);
    const before = ammoOf(sp);
    swapWithOffhand(sp, 1);
    await untilReloading(test, sp);
    await settle(test, sp);
    eq(ammoOf(sp), before, "magazines after the swap");
}, { maxTicks: 900 });

satest("ammo_kept_new_magazine_taken_out_during_reload", async (test) => {
    const sp = await gunWithMagazines(test, "yes:ak47", magazineWith(AR30, 1), [magazineWith(AR30, 25)]);
    sp.useItemInSlot(0); // the last round, so it reloads by itself
    await test.idle(2);
    sp.stopUsingItem();
    await untilReloading(test, sp);
    await test.idle(5);
    inventoryOf(sp).setItem(5, offhand(sp));
    setOffhand(sp, undefined);
    await settle(test, sp);
    eq(ammoOf(sp).split(", ").filter((s) => !s.includes("_empty")).join(), "ar_magazine_30:25 x1", "magazines with rounds");
    eq(countInInventory(sp, `${AR30}_empty`), 1, "empty magazines");
}, { maxTicks: 900 });

satest("ammo_kept_another_magazine_put_in_during_reload", async (test) => {
    const sp = await gunWithMagazines(test, "yes:ak47", magazineWith(AR30, 10), [magazineWith(AR30, 25), magazineWith(AR30, 15)]);
    const before = ammoOf(sp);
    swapWithOffhand(sp, 1);
    await untilReloading(test, sp);
    await test.idle(5);
    swapWithOffhand(sp, 2);
    await settle(test, sp);
    eq(ammoOf(sp), before, "magazines at the end");
    const inGun = offhand(sp); // a component is only valid as long as its item is kept
    eq(inGun.getComponent(ItemComponentTypes.Durability).damage, 15, "damage of the magazine in the gun");
}, { maxTicks: 900 });

// Slot 5 is empty, slot 6 holds another gun
for (const [name, slot] of [["the_hand", 5], ["another_gun", 6]]) {
    for (const [gun, spare] of [["yes:ak47", () => magazineWith(AR30, 25)], ["yes:remington870", () => new ItemStack("yes:shotgun_shell", 4)]]) {
        satest(`ammo_kept_gun_without_magazine_put_away_for_${name}_${gun.slice(4)}`, async (test) => {
            const sp = spawnHolding(test, gun);
            sp.setItem(new ItemStack("yes:desert_eagle", 1), 6, false);
            await test.idle(25);
            setOffhand(sp, undefined);
            await test.idle(15);
            const c = inventoryOf(sp);
            for (let i = 7; i < c.size; i++) { c.setItem(i, undefined); }
            const item = spare();
            c.setItem(1, item);
            const before = ammoOf(sp);
            swapWithOffhand(sp, 1);
            await untilReloading(test, sp);
            await test.idle(3);
            sp.selectedSlotIndex = slot;
            await test.idle(20);
            await settle(test, sp);
            eq(ammoOf(sp), before, "ammo at the end");
        }, { maxTicks: 900 });
    }
}

satest("ammo_kept_shells_taken_out_during_reload", async (test) => {
    const sp = await gunWithMagazines(test, "yes:remington870", new ItemStack("yes:shotgun_shell", 1), [new ItemStack("yes:shotgun_shell", 4)]);
    const before = ammoOf(sp);
    setOffhand(sp, new ItemStack("yes:shotgun_shell", 5)); // the 4 shells go to the one in the gun
    inventoryOf(sp).setItem(1, undefined);
    await untilReloading(test, sp);
    await test.idle(4);
    setOffhand(sp, new ItemStack("yes:shotgun_shell", 3));
    inventoryOf(sp).setItem(1, new ItemStack("yes:shotgun_shell", 2));
    await settle(test, sp);
    eq(ammoOf(sp), before, "shells after taking 2 out");
    eq(offhand(sp)?.amount, 3, "shells in the gun");
    setOffhand(sp, new ItemStack("yes:shotgun_shell", 5));
    inventoryOf(sp).setItem(1, undefined);
    await untilReloading(test, sp);
    await test.idle(4);
    setOffhand(sp, undefined);
    inventoryOf(sp).setItem(1, new ItemStack("yes:shotgun_shell", 5));
    await settle(test, sp);
    eq(ammoOf(sp), before, "shells after taking all of them out");
}, { maxTicks: 1500 });

// The new magazine drops with everything else, the old one is still in the gun
satest("ammo_kept_dying_during_reload", async (test) => {
    const sp = await gunWithMagazines(test, "yes:ak47", magazineWith(AR30, 20), [magazineWith(AR30, 25)]);
    swapWithOffhand(sp, 1);
    await untilReloading(test, sp);
    await test.idle(5);
    const { dimension } = sp;
    sp.kill();
    await test.idle(20);
    eq(ammoOf(sp), "", "magazines the dead player still has");
    eq(dimension.getEntities({ type: "minecraft:item" }).filter((e) => e.getComponent("minecraft:item").itemStack.typeId === AR30).length, 1, "dropped magazines");
}, { maxTicks: 900 });

// What a dead player drops: the magazine in the gun is not also lying next to it. Someone else picks up the gun and counts.
const AR30_EMPTY = `${AR30}_empty`, SHELL = "yes:shotgun_shell";
for (const [name, gun, inGun, inInventory, startReload] of [
    ["with_a_used_magazine", "yes:ak47", () => magazineWith(AR30, 20), () => [magazineWith(AR30, 25)]],
    ["with_a_full_magazine_and_a_stack", "yes:ak47", () => magazineWith(AR30, 30), () => [new ItemStack(AR30, 3)]],
    ["with_an_empty_magazine", "yes:ak47", () => new ItemStack(AR30_EMPTY, 1), () => []],
    ["with_shells", "yes:remington870", () => new ItemStack(SHELL, 3), () => [new ItemStack(SHELL, 10)]],
    ["without_a_magazine", "yes:ak47", () => undefined, () => [magazineWith(AR30, 25)]],
    // The one that is taken out of the gun is the same as the one that stays in the inventory
    ["while_reloading", "yes:ak47", () => magazineWith(AR30, 20), () => [magazineWith(AR30, 25), magazineWith(AR30, 20)], (sp) => swapWithOffhand(sp, 1)],
    ["while_reloading_shells", "yes:remington870", () => new ItemStack(SHELL, 1), () => [], (sp) => setOffhand(sp, new ItemStack(SHELL, 5))]
]) {
    satest(`ammo_kept_dying_${name}`, async (test) => {
        const sp = await gunWithMagazines(test, gun, inGun(), inInventory());
        let before = ammoOf(sp);
        if (startReload) {
            startReload(sp);
            if (gun !== "yes:ak47") { before = ammoOf(sp); }
            await untilReloading(test, sp);
            await test.idle(5);
        }
        const { location } = sp;
        sp.kill();
        await test.idle(15);
        eq(ammoOf(sp), "", "what the dead player still has");
        const finder = spawnHolding(test, undefined, { x: 8, y: FLOOR_Y + 1, z: 8 }, "finder"), c = inventoryOf(finder);
        await test.idle(10);
        finder.teleport(finder.dimension.getEntities({ type: "yes:dropped_firearm", location, closest: 1 })[0].location);
        await test.idle(12);
        let slot = 0;
        while (slot < c.size && c.getItem(slot)?.typeId !== gun) { slot++; }
        eq(slot < c.size, true, "the gun was found");
        if (slot > 0) { c.swapItems(slot, 0, c); }
        await settle(test, finder);
        const onGround = finder.dimension.getEntities({ type: "minecraft:item" }).map((e) => e.getComponent("minecraft:item").itemStack);
        eq(ammoOf(finder, onGround), before, "what was found");
    }, { maxTicks: 900 });
}

satest("ammo_kept_dying_with_keep_inventory", async (test) => {
    const sp = await gunWithMagazines(test, "yes:ak47", magazineWith(AR30, 20), [magazineWith(AR30, 25)]), before = ammoOf(sp), { dimension } = sp;
    dimension.runCommand("gamerule keepinventory true");
    try {
        sp.kill();
        await test.idle(30);
        sp.respawn();
        await test.idle(20);
    }
    finally { dimension.runCommand("gamerule keepinventory false"); }
    await settle(test, sp);
    eq(ammoOf(sp), before, "magazines after coming back");
}, { maxTicks: 900 });

// Something else in the offhand goes to the inventory when the gun is reloaded, and is not taken for the gun's own ammo
for (const [name, gun, ammo, other] of [
    ["shotgun_with_magazines_in_the_offhand", "yes:remington870", () => new ItemStack(SHELL, 4), () => magazineWith(AR30, 7)],
    ["shotgun_with_a_shield", "yes:remington870", () => new ItemStack(SHELL, 4), () => new ItemStack("minecraft:shield", 1)],
    ["rifle_with_shells_in_the_offhand", "yes:ak47", () => magazineWith(AR30, 25), () => new ItemStack(SHELL, 9)],
    ["rifle_with_a_shield", "yes:ak47", () => magazineWith(AR30, 25), () => new ItemStack("minecraft:shield", 1)]
]) {
    satest(`ammo_kept_${name}`, async (test) => {
        const sp = await gunWithMagazines(test, gun, undefined, [ammo(), new ItemStack(AR30, 3)].slice(0, gun === "yes:ak47" ? 1 : 2));
        setOffhand(sp, other());
        await test.idle(5);
        const all = () => `${ammoOf(sp)}, shield x${countInInventory(sp, "minecraft:shield") + (offhand(sp)?.typeId === "minecraft:shield" ? 1 : 0)}`, before = all();
        await clickFire(test, sp, 1, 5);
        await untilReloading(test, sp);
        await settle(test, sp);
        eq(all(), before, "items after the reload");
        eq(offhand(sp)?.typeId, ammo().typeId, "offhand after the reload");
    }, { maxTicks: 900 });
}

satest("magazine_takes_only_the_bullets_that_fit", async (test) => {
    const sp = spawnHolding(test, "yes:sniper_magazine_3_empty"), c = inventoryOf(sp);
    sp.setItem(new ItemStack("yes:bullet", 20), 1, false);
    await test.idle(10);
    await clickFire(test, sp, 1, 5);
    eq(ammoOf(sp), "sniper_magazine_3:3 x1", "magazine after loading");
    eq(countInInventory(sp, "yes:bullet"), 17, "bullets left");
    // the other empty ones of the stack land on the ground when there is no room
    for (let i = 2; i < c.size; i++) { c.setItem(i, new ItemStack("minecraft:stick", 64)); }
    c.setItem(0, new ItemStack("yes:sniper_magazine_3_empty", 4));
    await test.idle(10);
    await clickFire(test, sp, 1, 5);
    const onGround = sp.dimension.getEntities({ type: "minecraft:item" }).map((e) => e.getComponent("minecraft:item").itemStack).filter((s) => s.typeId === "yes:sniper_magazine_3_empty").reduce((n, s) => n + s.amount, 0);
    eq(countInInventory(sp, "yes:sniper_magazine_3_empty") + onGround, 3, "empty magazines left");
}, { maxTicks: 300 });
