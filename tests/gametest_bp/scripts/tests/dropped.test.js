import { ItemStack, EntityComponentTypes } from "@minecraft/server";
import { satest, spawnHolding, eq, FLOOR_Y } from "../lib.js";
import { GUNS } from "../generated_guns.js";

const NEAR = { x: 3, y: FLOOR_Y + 1, z: 8 }, FAR = { x: 12, y: FLOOR_Y + 1.2, z: 8 };
const typesNear = (test, type) => test.getDimension().getEntities({ type, location: test.worldLocation({ x: 8, y: 2, z: 8 }), maxDistance: 24 });
const guns = (test) => typesNear(test, "yes:dropped_firearm");
const items = (test) => typesNear(test, "minecraft:item").map((e) => e.getComponent(EntityComponentTypes.Item).itemStack.typeId);
const carried = (entity) => entity.getComponent(EntityComponentTypes.Inventory).container.getItem(0);
const holds = (player, typeId) => { const c = player.getComponent(EntityComponentTypes.Inventory).container; let n = 0; for (let i = 0; i < c.size; i++) { if (c.getItem(i)?.typeId === typeId) { n++; } } return n; };
function drop(test, typeId, pos = FAR, mark) {
    const stack = new ItemStack(typeId, 1);
    if (mark) { stack.setDynamicProperty("mark", mark); }
    const entity = test.getDimension().spawnItem(stack, test.worldLocation(pos));
    if (entity.isValid) { entity.clearVelocity(); }
}

// Every gun on the ground is an entity with the right model number, and other items stay items
satest("dropped_guns_show_their_own_model", async (test) => {
    for (const [i, gun] of Object.keys(GUNS).entries()) {
        drop(test, gun);
        await test.idle(3);
        eq(guns(test).length, 1, `${gun}: dropped guns`);
        eq(items(test).length, 0, `${gun}: item entities`);
        eq(guns(test)[0].getProperty("yes:gun"), i, `${gun}: model`);
        eq(guns(test)[0].getProperty("yes:optic"), 0, `${gun}: optic`);
        guns(test)[0].remove();
        await test.idle(1);
    }
    drop(test, "minecraft:stick");
    await test.idle(3);
    eq(items(test).join(), "minecraft:stick", "a stick stays an item");
    eq(guns(test).length, 0, "a stick is no gun");
}, { maxTicks: 300 });

// Walking over it gives back the same item, once, and not from far away or with a full inventory
satest("dropped_gun_is_picked_up_once", async (test) => {
    const sp = spawnHolding(test, undefined, NEAR), container = sp.getComponent(EntityComponentTypes.Inventory).container;
    drop(test, "yes:ak47", FAR, "mine");
    await test.idle(30);
    eq(guns(test).length, 1, "stays on the ground while nobody is near");
    for (let i = 0; i < container.size; i++) { container.setItem(i, new ItemStack("minecraft:stick", 64)); }
    sp.teleport(test.worldLocation(FAR));
    await test.idle(20);
    eq(guns(test).length, 1, "stays on the ground with a full inventory");
    container.setItem(7, undefined);
    await test.idle(10);
    eq(holds(sp, "yes:ak47"), 1, "guns in the inventory");
    eq(guns(test).length, 0, "nothing left on the ground");
    eq(container.getItem(7)?.getDynamicProperty("mark"), "mine", "data saved in the item");
    eq(items(test).filter((t) => t.startsWith("yes:")).length, 0, "no copy on the ground");
}, { maxTicks: 300 });

// A thrown gun flies away, does not come right back, and can be fetched
satest("dropped_gun_that_was_thrown_does_not_come_right_back", async (test) => {
    const sp = spawnHolding(test, "yes:desert_eagle", NEAR);
    await test.idle(25);
    const start = sp.location;
    sp.dropSelectedItem();
    await test.idle(25);
    eq(holds(sp, "yes:desert_eagle"), 0, "guns in the inventory after the throw");
    eq(guns(test).length, 1, "dropped guns");
    const at = guns(test)[0].location, distance = Math.hypot(at.x - start.x, at.z - start.z);
    eq(distance > 0.8 && distance < 8, true, `thrown a few blocks (${distance.toFixed(2)})`);
    await test.idle(30);
    sp.teleport(guns(test)[0].location);
    await test.idle(20);
    eq(holds(sp, "yes:desert_eagle"), 1, "guns in the inventory after walking to it");
    eq(guns(test).length, 0, "nothing left on the ground");
}, { maxTicks: 300 });

// A hopper takes it like any item
satest("hopper_takes_a_dropped_gun", async (test) => {
    const pos = { x: 10, y: FLOOR_Y + 1, z: 8 };
    test.setBlockType("minecraft:hopper", pos);
    drop(test, "yes:awm", { x: 10.5, y: FLOOR_Y + 2.3, z: 8.5 });
    await test.idle(60);
    const container = test.getBlock(pos).getComponent("inventory").container;
    let n = 0; for (let i = 0; i < container.size; i++) { if (container.getItem(i)?.typeId === "yes:awm") { n++; } }
    eq(n, 1, "guns in the hopper");
    eq(guns(test).length, 0, "nothing left on top");
}, { maxTicks: 200 });

// Nothing hurts it, but /kill and the void remove it for good
satest("dropped_gun_survives_damage_but_not_the_void", async (test) => {
    drop(test, "yes:p90");
    await test.idle(5);
    const gun = guns(test)[0];
    gun.applyDamage(50);
    gun.setOnFire(3);
    await test.idle(40);
    eq(guns(test).length, 1, "after damage and fire");
    eq(carried(guns(test)[0])?.typeId, "yes:p90", "still carries the gun");
    test.getDimension().runCommand("kill @e[type=yes:dropped_firearm]");
    const sp = spawnHolding(test, undefined, FAR); // nobody can grab it while it falls over
    await test.idle(30);
    eq(guns(test).length + items(test).length + holds(sp, "yes:p90"), 0, "after /kill");
    sp.teleport(test.worldLocation(NEAR));
    drop(test, "yes:p90");
    await test.idle(5);
    const falling = guns(test)[0], at = falling.location;
    falling.teleport({ x: at.x, y: -110, z: at.z });
    await test.idle(60);
    eq(falling.isValid, false, "in the void");
}, { maxTicks: 300 });
