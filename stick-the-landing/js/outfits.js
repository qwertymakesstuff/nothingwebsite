// Outfits (Phase 6): colour schemes for the player, unlocked by total stars like the shapes.
// Colours only: the body, poses and physics are the same in every outfit. The chosen one is saved
// in the settings (`outfit`); one that is unknown or not unlocked plays as the default.
//   hoodie / hoodieDark  top and sleeves (dark = the far arm)
//   pants / pantsDark    hips and legs (dark = the far leg)
//   shoe / shoeDark      shoes (dark = the far foot)
//   hair                 hair
// The skin is the same in every outfit.

export const OUTFITS = [
  { id: 'classic', name: 'Classic', unlock: 0, hoodie: '#ff6b4a', hoodieDark: '#c9452c', pants: '#2b3a67', pantsDark: '#1d2849', shoe: '#f4f4f4', shoeDark: '#cfcfcf', hair: '#3a2618' },
  { id: 'teal', name: 'Teal', unlock: 0, hoodie: '#2ec4b6', hoodieDark: '#1d8a80', pants: '#3d3d4e', pantsDark: '#2a2a37', shoe: '#ffd166', shoeDark: '#d9ad45', hair: '#22150c' },
  { id: 'lime', name: 'Lime', unlock: 5, hoodie: '#a3e635', hoodieDark: '#6f9f1f', pants: '#1f2937', pantsDark: '#141b25', shoe: '#f4f4f4', shoeDark: '#cfcfcf', hair: '#5a3a1e' },
  { id: 'berry', name: 'Berry', unlock: 10, hoodie: '#d6336c', hoodieDark: '#9c2350', pants: '#f1e4d3', pantsDark: '#cdbda8', shoe: '#30333a', shoeDark: '#1f2126', hair: '#1a1a1a' },
  { id: 'storm', name: 'Storm', unlock: 15, hoodie: '#5b6c8f', hoodieDark: '#3f4c68', pants: '#e9ecef', pantsDark: '#c4c9ce', shoe: '#ff6b4a', shoeDark: '#c9452c', hair: '#7a4a24' },
  { id: 'violet', name: 'Violet', unlock: 20, hoodie: '#8b5cf6', hoodieDark: '#6236c9', pants: '#111827', pantsDark: '#0a0f18', shoe: '#7dffb0', shoeDark: '#55c985', hair: '#2b1810' },
  { id: 'sunset', name: 'Sunset', unlock: 25, hoodie: '#ff9f1c', hoodieDark: '#cc7a0e', pants: '#6a1b4d', pantsDark: '#4a1236', shoe: '#ffe8d6', shoeDark: '#e0c6b1', hair: '#120c08' },
  // the 30-star finish: gold all over, with a bright and a deep shade for the near and far sides
  { id: 'gold', name: 'Gold', unlock: 30, finish: 'gold', hoodie: '#f5c542', hoodieDark: '#b8891f', pants: '#d4a52a', pantsDark: '#9c7414', shoe: '#fff1b8', shoeDark: '#e0c66e', hair: '#5c3d10' },
];
export const OUTFIT_IDS = OUTFITS.map(o => o.id);
export const DEFAULT_OUTFIT = 'classic';
export const outfitById = id => OUTFITS.find(o => o.id === id) || OUTFITS[0];
export const outfitUnlocked = (id, stars) => { const o = OUTFITS.find(x => x.id === id); return !!o && stars >= o.unlock; };
// The outfit to wear: the saved one if it exists and is unlocked, else the default.
export const activeOutfit = (id, stars) => (outfitUnlocked(id, stars) ? id : DEFAULT_OUTFIT);
// Outfits whose star requirement a result has just crossed (before < unlock <= after), not yet
// announced (`seen`, from the settings). The two free ones are never announced.
export const newOutfitUnlocks = (before, after, seen = []) =>
  OUTFITS.filter(o => o.unlock > before && o.unlock <= after && !seen.includes(o.id)).map(o => o.id);
