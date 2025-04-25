/**
I want you to create a table all possible combinations of assault rifles according to these categories and attributes.

But first, let me explain how the usable magazines work:

1. All guns will be able to equip the normal magazine, which is one without any special abilities. 
2. Some guns will use 25 ammo magazines (Rif 25), some will use 30 (Rif 30), and some will use 50 (Rif 50). Guns that use more ammo magazines can always use the same magazine type with less ammo.
3. There are many magazine types, denoted by parenthesis and a letter inside:
    (B) is boat-tail: Reduce spread/cam shake 25%, reduce HS dmg 10%
    (P) is armor piercing: Ignores armor resistance & 2x damage to shields
    (M) is anti-material: pierces through blocks
    (E) is exploding: more potent for breaking blocks with bullets
    (I) is incendiary: sets person/block on fire
4. Magazines are grouped together by ammo count. For example, Rif 25 is equivalent to Rif 20 (M) such that a gun using Rif 25 ammo and can use anti-material magazines will use Rif 20 (M), not Rif 25 (M)
5. A gun can have many ammo types, but in general, should only have no more than 2 special ammo types plus the normal ammo type.

Now, I will give you the different possible attributes:
1. Firing Mode: Auto, Burst, Burst & Auto, or Semi & Auto
2. Fire Rate: Fast, Normal, Slow
3. Bullet Damage: 20 to 40 damage
4. Headshot Multiplier: 1.4x to 1.8x
5. Pierce: 1 to 2
6. Knockback Amount: Low, Mid, High
7. Spread & Cam Shake: Low, Mid, High
8. Usable Magazines: 
    Rif 25
    Rif 25 (B)
    Rif 18 (P)
    Rif 20 (M)
    Rif 20 (E)
    Rif 20 (I)

    Rif 30
    Rif 30 (B)
    Rif 20 (P)
    Rif 25 (M)
    Rif 25 (E)
    Rif 25 (I)

    Rif 50
    Rif 50 (B)
    Rif 30 (P)
    Rif 35 (M)
    Rif 35 (E)
    Rif 35 (I)
9. Reload Time: Very fast, Fast, Normal, Slow, Very slow
 */




//|---------------------------------------|
//|---------------------------------------|
//| includes                              |
//|---------------------------------------|
//|---------------------------------------|

#include <set>
#include <variant>
#include <magic_enum.hpp>
#include <unordered_map>
using namespace std;




//|---------------------------------------|
//|---------------------------------------|
//| attribute types                       |
//|---------------------------------------|
//|---------------------------------------|

enum class FiringModes {
    SemiBoltAction,
    Semi,
    Burst,
    Auto,
    SemiAndBurst,
    SemiAndAuto,
    BurstAndAuto,
    All
};


enum class firingRates {
    Slow,
    Normal,
    Fast
};

enum class Spread {
    VeryLow,
    Low,
    Medium,
    High,
    VeryHigh
};

enum class Magazines {
    Normal,
    HollowPoint,
    ArmorPiercing,
    AntiMaterial,
    Exploding,
    Incendiary
};

enum class ReloadTime {
    VerySlow,
    Slow,
    Normal,
    Fast,
    VeryFast
};

//BulletDamage goes from 5 --> 120 increments of 1

//HeadshotMultiplier goes from 1.2 --> 1.8 increments of 0.1

//Pierce goes from 1 --> 4 increments of 1

//Magazine size goes from 1 --> 100 increments of 1



//|---------------------------------------|
//|---------------------------------------|
//| typedefs & firearmAttributes          |
//|---------------------------------------|
//|---------------------------------------|

typedef variant<FiringModes, firingRates, Spread, Magazines, ReloadTime, int, double> attribute;
using attributeType = variant<FiringModes, firingRates, Spread, Magazines, ReloadTime, int, double>;
