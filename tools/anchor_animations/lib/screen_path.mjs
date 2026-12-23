// The way the gun moves on the screen while walking and sprinting, from the player's point of view. The crosshair moves the same way.
import { apply, chain } from './math.mjs';
import { FIRST_PERSON_BASE, GUN_CENTER, WORLD_TO_VIEW } from './stage.mjs';
import { samplePose, strideAt } from './rig.mjs';
import { openStage } from './settings.mjs';
import { staticClips } from './poses.mjs';

const STEPS = 24;
const WAVES = [Math.cos, Math.sin, a => Math.cos(2 * a), a => Math.sin(2 * a)];

// Where the gun is on the screen at a moment of the stride (1 = a full one): halfway between its grip and its sight.
// Screen units: 1 is as far from the middle as something 45 degrees to the side.
export function gunOnScreen(stage, clip, phase) {
	const pose = samplePose([{ bones: FIRST_PERSON_BASE }, stage.sizeLayer, { ...clip, override_previous_animation: true }], 0, { v: strideAt(phase), q: {} });
	const toView = chain(WORLD_TO_VIEW, stage.model.matrix('firearm', pose));
	const [a, b] = [GUN_CENTER, stage.anchorInGun('sight')].map(p => apply(toView, p)).map(([x, y, z]) => [x / -z, y / -z]);
	return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

// { x, y } of one animation, each as the amplitudes of WAVES. The middle of the path is left out.
export function pathOf(stage, clip) {
	const points = Array.from({ length: STEPS }, (_, i) => gunOnScreen(stage, clip, i / STEPS));
	const fit = axis => WAVES.map(wave => 2 / STEPS * points.reduce((sum, p, i) => sum + p[axis] * wave(2 * Math.PI * i / STEPS), 0));
	return { x: fit(0), y: fit(1) };
}
export const pointOn = (path, phase) => ['x', 'y'].map(axis => path[axis].reduce((sum, n, i) => sum + n * WAVES[i](2 * Math.PI * phase), 0));

// Every gun moves nearly the same way in the same animation, so one path (the average) is enough for all of them.
export function gunPaths(guns) {
	const sums = { hold: [], hipfire: [], run: [], runHigh: [] };
	for (const gun of guns) {
		const stage = openStage(gun.id), clips = staticClips(stage);
		for (const name of Object.keys(sums)) if (name !== 'runHigh' || gun.usesGunUpRun) sums[name].push(pathOf(stage, clips[name === 'runHigh' ? 'run_high' : name]));
	}
	return Object.fromEntries(Object.entries(sums).map(([name, paths]) => {
		const mean = Object.fromEntries(['x', 'y'].map(axis => [axis, WAVES.map((_, i) => paths.reduce((sum, p) => sum + p[axis][i], 0) / paths.length)]));
		const size = Math.max(...Array.from({ length: 360 }, (_, i) => Math.hypot(...pointOn(mean, i / 360))));
		return [name, Object.fromEntries(['x', 'y'].map(axis => [axis, mean[axis].map(n => +(n / size).toFixed(3) + 0)]))];
	}));
}
