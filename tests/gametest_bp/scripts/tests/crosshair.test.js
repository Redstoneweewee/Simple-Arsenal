import { satest, spawnHolding, FLOOR_Y } from "../lib.js";

// The crosshair is drawn by 2 helper entities close to the player that take turns (BP/scripts/Crosshair/CrosshairEntity.js)
const helpers = (sp) => sp.dimension.getEntities({ type: "yes:crosshair_entity", location: sp.getHeadLocation(), maxDistance: 20 });
const prop = (sp, name) => {
    const found = helpers(sp);
    if (found.length !== 2) { throw new Error(`expected 2 crosshair entities near the player, found ${found.length}`); }
    const values = found.map((e) => e.getProperty(name));
    if (name === "yes:visible") { return values.filter((v) => v).length === 1; }
    if (values[0] !== values[1]) { throw new Error(`${name} should be the same on both (${values})`); }
    return values[0];
};
const spread = (sp) => prop(sp, "yes:spread");
const sway = (sp) => prop(sp, "yes:sway"); // phase + 360 * the animation of the gun + 1440 while sprinting
const clip = (sp) => ["hold", "hipfire", "run", "runHigh"][Math.floor(sway(sp) / 360) % 4];
const near = (actual, expected, what) => {
    if (Math.abs(actual - expected) > 0.011) { throw new Error(`${what}: expected about ${expected}, got ${actual}`); }
};

// Standing still, the crosshair is the gun's minSpreadDegrees (FirearmsList.js) and doesn't swing.
satest("crosshair_still_is_min_spread", async (test) => {
    const sp = spawnHolding(test, "yes:remington870");
    await test.idle(30);
    near(spread(sp), 1, "remington870 spread");
    test.assert(prop(sp, "yes:visible") === true, "should be visible");
    const before = sway(sp);
    await test.idle(20);
    test.assert(sway(sp) === before && before < 360, `should not swing (${before}, ${sway(sp)})`);
});

// Walking and running widen it and make it swing, stopping undoes both.
satest("crosshair_moves_with_player", async (test) => {
    const sp = spawnHolding(test, "yes:awm", { x: 3, y: FLOOR_Y + 1, z: 8 });
    await test.idle(30);
    near(spread(sp), 0.1, "awm spread standing");
    let walk = 0;
    const sways = new Set();
    sp.moveRelative(0, 1, 1);
    for (let i = 0; i < 30; i++) {
        await test.idle(1);
        walk = Math.max(walk, spread(sp));
        sways.add(sway(sp));
        test.assert(sp.getProperty("yes:gun_swing") === sway(sp), "the gun should get the same swing as the crosshair");
    }
    sp.stopMoving();
    test.assert(walk > 0.4, `spread while moving ${walk} should be above 0.4`);
    test.assert(sways.size >= 3 && sways.size < 12, `should swing while moving, and sync it sometimes but not every tick (${sways.size} of 30)`);
    await test.idle(30);
    near(spread(sp), 0.1, "awm spread after stopping");
    const stopped = sway(sp);
    await test.idle(20);
    test.assert(sway(sp) === stopped, `should stop swinging (${stopped}, ${sway(sp)})`);
}, { maxTicks: 250 });

// The crosshair moves like the gun does in the animation that it plays: v.run_time and hold_run_state in the resource pack.
for (const [gun, lifts] of [["yes:ak47", true], ["yes:awm", false]]) {
    satest(`crosshair_follows_sprint_${gun.slice(4)}`, async (test) => {
        const sp = spawnHolding(test, gun, { x: 3, y: FLOOR_Y + 1, z: 8 });
        await test.idle(40);
        test.assert(clip(sp) === "hold", `standing: ${clip(sp)}`);
        const seen = [];
        for (let i = 0; i < 40; i++) {
            sp.isSprinting = true;
            await test.idle(1);
            seen.push(clip(sp));
        }
        const lifted = seen.indexOf("runHigh");
        test.assert(seen[5] === "run", `sprinting: ${seen[5]}`);
        test.assert(lifts ? lifted > 14 && lifted < 24 : lifted < 0, `gun up after ${lifted} ticks`);
        sp.useItemInSlot(0);
        await test.idle(3);
        test.assert(clip(sp) === "hipfire", `shooting: ${clip(sp)}`);
        sp.stopUsingItem();
        sp.isSprinting = false;
        await test.idle(70);
        test.assert(clip(sp) === "hold", `after shooting: ${clip(sp)}`);
    }, { maxTicks: 300 });
}

// Shooting widens it through recoil.
satest("crosshair_widens_with_recoil", async (test) => {
    const sp = spawnHolding(test, "yes:ak47");
    await test.idle(30);
    const before = spread(sp);
    sp.useItemInSlot(0);
    await test.idle(20);
    const during = spread(sp);
    sp.stopUsingItem();
    test.assert(during > before + 0.1, `spread ${during} should be above ${before}`);
});

// Aiming hides it, putting the gun away removes it, and it keeps up with the player.
satest("crosshair_entity_lifecycle", async (test) => {
    const sp = spawnHolding(test, "yes:ak47");
    await test.idle(30);
    const start = sp.location;
    const visibleId = () => helpers(sp).find((e) => e.getProperty("yes:visible"))?.id;
    const first = visibleId();
    sp.teleport({ x: start.x, y: start.y + 14, z: start.z });
    await test.idle(3);
    test.assert(visibleId() === first, "should not swap before the hidden one has arrived");
    await test.idle(12);
    test.assert(prop(sp, "yes:visible") === true && visibleId() !== first, "should swap to the one that moved to the player");
    sp.isSneaking = true;
    await test.idle(20);
    test.assert(helpers(sp).every((e) => e.getProperty("yes:visible") === false), "should hide while aiming");
    sp.isSneaking = false;
    await test.idle(20);
    test.assert(prop(sp, "yes:visible") === true, "should come back after aiming");
    sp.selectedSlotIndex = 5;
    await test.idle(5);
    test.assert(helpers(sp).every((e) => e.getProperty("yes:visible") === false), "should hide without a gun");
    await test.idle(60);
    test.assert(helpers(sp).length === 0, "should be removed without a gun");
    sp.selectedSlotIndex = 0;
    await test.idle(10);
    test.assert(prop(sp, "yes:visible") === true, "should come back with the gun");
}, { maxTicks: 250 });

// Turned off in the settings (a score, so tests can change it): no helper entities, also not from shooting. It comes back when turned on.
satest("crosshair_setting_off", async (test) => {
    const set = (value) => test.getDimension().runCommand(`scoreboard players set dynamicCrosshair Settings ${value}`);
    const sp = spawnHolding(test, "yes:ak47");
    try {
        await test.idle(30);
        test.assert(helpers(sp).length === 2, "should be on by default");
        set(0);
        await test.idle(60);
        test.assert(helpers(sp).length === 0, "should be removed when turned off");
        sp.useItemInSlot(0);
        await test.idle(20);
        sp.stopUsingItem();
        test.assert(sp.getProperty("yes:recoil") > 0, "should still shoot");
        test.assert(helpers(sp).length === 0, "shooting should not bring it back");
    }
    finally { set(1); }
    await test.idle(10);
    test.assert(prop(sp, "yes:visible") === true, "should come back when turned on");
}, { maxTicks: 250 });
