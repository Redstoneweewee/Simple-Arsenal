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
const sway = (sp) => prop(sp, "yes:sway"); // phase + 360 * (0 standing, 1 walking, 2 running)
const near = (actual, expected, what) => {
    if (Math.abs(actual - expected) > 0.011) { throw new Error(`${what}: expected about ${expected}, got ${actual}`); }
};

// Standing still, the crosshair is the gun's minSpreadDegrees (FirearmsList.js) and doesn't swing.
satest("crosshair_still_is_min_spread", async (test) => {
    const sp = spawnHolding(test, "yes:remington870");
    await test.idle(30);
    near(spread(sp), 1, "remington870 spread");
    test.assert(prop(sp, "yes:visible") === true, "should be visible");
    test.assert(sway(sp) < 360, `should not swing (${sway(sp)})`);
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
    const swings = [...sways].filter((s) => s >= 360).length;
    test.assert(swings >= 2 && swings < 10, `should swing while moving, and sync it sometimes but not every tick (${swings} of 30)`);
    await test.idle(30);
    near(spread(sp), 0.1, "awm spread after stopping");
    test.assert(sway(sp) < 360, `should stop swinging (${sway(sp)})`);
}, { maxTicks: 250 });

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
