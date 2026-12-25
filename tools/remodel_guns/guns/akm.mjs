// AKM: sheet metal receiver, ribbed cover with a rail, swollen handguard, slanted muzzle brake. The rest is the AK-47's.
import { recipe as ak47, build as base } from './ak47.mjs';

export const recipe = { ...ak47, id: 'akm', name: 'AKM', template: 'akm', scope: 'none', points: { ...ak47.points, rail: [0, 47, -165] } };
export const build = () => base({ metal: { color: '#303133', kind: 'metal' }, dark: { color: '#1f2022', kind: 'metal' }, wood: { color: '#44291c', kind: 'wood' }, wooddark: { color: '#24150e', kind: 'wood', calm: 0.5 }, magazine: { color: '#292a2c', kind: 'metal' } });
