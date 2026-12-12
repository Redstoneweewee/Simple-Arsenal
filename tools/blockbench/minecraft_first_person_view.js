// Adds Minecraft's first-person camera to Blockbench's camera angle list, for the gun
// models in packs/RP/models/entity/firearm (the ones the game loads, not the helpers).
//
// Where the numbers come from:
//   In game, first_person_base turns the whole gun with root rotation [90, 360, -180] and
//   position [-10, 16.5, 22.5]. Opened in Blockbench the gun isn't turned, so the camera is
//   instead: the game's eye at [0, EYE, 0] looking along +Z becomes a straight-down view
//   from [10, 22.5, 16.5 - EYE]. If first_person_base changes, change this too.
//   EYE and the fields of view were measured from in-game screenshots.
(function () {
	const EYE = 27.53;
	const view = (id, name, fov) => ({
		id, name, fov,
		projection: 'perspective',
		position: [10, 22.5, 16.5 - EYE],
		target: [10, 6.5, 16.5 - EYE],
		aspect_ratio: 16 / 9,
		default: true, // hides the edit/delete entries, which would drop the field of view
		condition: () => Format && Format.id.startsWith('bedrock')
	});
	const views = [
		view('mc_first_person', 'Minecraft first person', 70),
		view('mc_first_person_aim', 'Minecraft first person (aiming)', 65)
	];
	const actions = [];

	BBPlugin.register('minecraft_first_person_view', {
		title: 'Minecraft First Person View',
		author: 'Simple Arsenal',
		icon: 'videocam',
		description: "Camera angles that match Minecraft's first-person view of Simple Arsenal guns.",
		version: '1.0.0',
		variant: 'both',
		onload() {
			views.forEach(preset => {
				DefaultCameraPresets.push(preset);
				const action = new Action(preset.id, {
					name: preset.name,
					icon: 'videocam',
					category: 'view',
					condition: preset.condition,
					click: () => Preview.selected.loadAnglePreset(preset)
				});
				MenuBar.addAction(action, 'view');
				actions.push(action);
			});
		},
		onunload() {
			views.forEach(preset => DefaultCameraPresets.remove(preset));
			actions.forEach(action => action.delete());
		}
	});
})();
