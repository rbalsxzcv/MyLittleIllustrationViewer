// 공용 상태
import { api } from './api.js';

export const state = { cards: [], rarities: [], status: null, settings: null };

const loader = (key, url) => async () => (state[key] = await api.get(url));
export const reloadCards = loader('cards', '/api/cards');
export const reloadSettings = loader('settings', '/api/settings');
export const reloadStatus = loader('status', '/api/status');
