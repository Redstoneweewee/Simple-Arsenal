import { satest, spawnHolding, offhand, health, eq, FLOOR_Y } from "../lib.js";

// gun -> default magazine (from packs/BP/scripts/3Lists/FirearmsList.js). Update when guns change.
const GUNS = {
    "yes:ak47": "yes:ar_magazine_30",
    "yes:akm": "yes:ar_magazine_30",
    "yes:m4a1": "yes:ar_magazine_30",
    "yes:ar15": "yes:dmr_magazine_15",
    "yes:hk417": "yes:dmr_magazine_15",
    "yes:awm": "yes:sniper_magazine_6",
    "yes:mk13": "yes:sniper_magazine_3",
    "yes:p90": "yes:p90_magazine_50",
    "yes:ump45": "yes:smg_magazine_24",
    "yes:desert_eagle": "yes:pistol_magazine_8",
    "yes:remington870": "yes:shotgun_shell",
};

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
