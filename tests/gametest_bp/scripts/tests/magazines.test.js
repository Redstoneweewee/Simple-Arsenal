import { ItemStack, EntityComponentTypes, ItemComponentTypes } from "@minecraft/server";
import { satest, spawnHolding, offhand, eq, FLOOR_Y } from "../lib.js";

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

// Firing all 8 rounds empties the offhand magazine; the next trigger pull reloads from a spare.
satest("desert_eagle_empties_then_reloads_from_spare", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle");
    sp.setItem(new ItemStack("yes:pistol_magazine_8", 1), 1, false);
    await test.idle(20);
    sp.lookAtBlock({ x: 3, y: FLOOR_Y + 1, z: 15 });
    const clicks = await fireUntilEmpty(test, sp, 12);
    eq(clicks, 8, "clicks needed to empty an 8-round magazine");
    eq(offhand(sp)?.typeId, "yes:pistol_magazine_8_empty", "offhand after emptying");
    eq(sp.getProperty("yes:firearm_has_ammo"), false, "yes:firearm_has_ammo when empty");

    await clickFire(test, sp, 1);          // empty click starts the reload
    await test.idle(80);                    // reload swap is 30 ticks; leave plenty of slack
    const mag = offhand(sp);
    eq(mag?.typeId, "yes:pistol_magazine_8", "offhand after reload");
    eq(sp.getProperty("yes:firearm_has_ammo"), true, "yes:firearm_has_ammo after reload");
    eq(sp.getProperty("yes:is_shooting"), false, "yes:is_shooting after reload");
    const d = mag.getComponent(ItemComponentTypes.Durability);
    eq(d.damage, 0, "desert eagle must not fire an extra round after reload");
    eq(countInInventory(sp, "yes:pistol_magazine_8"), 0, "spare full magazines left in inventory");
}, { maxTicks: 500 });

// Short right-click tap to reload a full-auto gun must not keep firing once reload finishes.
satest("short_tap_reload_does_not_autofire_after_reload", async (test) => {
    const sp = spawnHolding(test, "yes:ak47");
    sp.setItem(new ItemStack("yes:ar_magazine_30", 1), 1, false);
    await test.idle(20);
    // Drain the magazine in full auto until empty.
    sp.useItemInSlot(0);
    for (let i = 0; i < 120; i++) {
        await test.idle(1);
        if (offhand(sp)?.typeId === "yes:ar_magazine_30_empty") { break; }
    }
    sp.stopUsingItem();
    await test.idle(5);
    eq(offhand(sp)?.typeId, "yes:ar_magazine_30_empty", "offhand emptied");
    eq(sp.getProperty("yes:firearm_has_ammo"), false, "firearm_has_ammo when empty");

    // 1-tick short tap to trigger auto-reload.
    sp.useItemInSlot(0);
    await test.idle(1);
    sp.stopUsingItem();
    await test.idle(80); // swap 30 + cock 8 = 38 ticks + plenty of slack
    const mag = offhand(sp);
    eq(mag?.typeId, "yes:ar_magazine_30", "offhand after reload");
    eq(sp.getProperty("yes:firearm_has_ammo"), true, "firearm_has_ammo after reload");
    eq(sp.getProperty("yes:is_shooting"), false, "is_shooting stays false after reload");
    const d = mag.getComponent(ItemComponentTypes.Durability);
    eq(d.damage, 0, "ak47 must not fire after reload finishes");
}, { maxTicks: 400 });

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
