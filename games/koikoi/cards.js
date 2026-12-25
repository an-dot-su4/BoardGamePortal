// 花札48枚（12か月×4枚）。type: hikari=光 / tane=タネ / tan=短冊 / kasu=カス
export const MONTHS = [
  null,
  { name: '松', icon: '🌲', color: '#2f6b3b' },
  { name: '梅', icon: '🌺', color: '#b0305a' },
  { name: '桜', icon: '🌸', color: '#d9739a' },
  { name: '藤', icon: '🪻', color: '#7a5aa8' },
  { name: '菖蒲', icon: '💠', color: '#3f5fa8' },
  { name: '牡丹', icon: '🌹', color: '#b8323c' },
  { name: '萩', icon: '🍂', color: '#a5523a' },
  { name: '芒', icon: '🌾', color: '#a08a3a' },
  { name: '菊', icon: '🌼', color: '#c99a1f' },
  { name: '紅葉', icon: '🍁', color: '#c4421e' },
  { name: '柳', icon: '🌿', color: '#4d7a3a' },
  { name: '桐', icon: '🍃', color: '#5a6b7a' },
];

const C = (m, k, type, name, mark, tag = null) => ({ id: `${m}${k}`, m, type, name, mark, tag });
export const CARDS = [
  C(1, 'a', 'hikari', '松に鶴', '🕊️', 'tsuru'), C(1, 'b', 'tan', '松に赤短', '🎀', 'aka'), C(1, 'c', 'kasu', '松のカス', ''), C(1, 'd', 'kasu', '松のカス', ''),
  C(2, 'a', 'tane', '梅に鶯', '🐦'), C(2, 'b', 'tan', '梅に赤短', '🎀', 'aka'), C(2, 'c', 'kasu', '梅のカス', ''), C(2, 'd', 'kasu', '梅のカス', ''),
  C(3, 'a', 'hikari', '桜に幕', '🎪', 'maku'), C(3, 'b', 'tan', '桜に赤短', '🎀', 'aka'), C(3, 'c', 'kasu', '桜のカス', ''), C(3, 'd', 'kasu', '桜のカス', ''),
  C(4, 'a', 'tane', '藤にほととぎす', '🐤'), C(4, 'b', 'tan', '藤に短冊', '📜'), C(4, 'c', 'kasu', '藤のカス', ''), C(4, 'd', 'kasu', '藤のカス', ''),
  C(5, 'a', 'tane', '菖蒲に八橋', '🌉'), C(5, 'b', 'tan', '菖蒲に短冊', '📜'), C(5, 'c', 'kasu', '菖蒲のカス', ''), C(5, 'd', 'kasu', '菖蒲のカス', ''),
  C(6, 'a', 'tane', '牡丹に蝶', '🦋', 'cho'), C(6, 'b', 'tan', '牡丹に青短', '🔷', 'ao'), C(6, 'c', 'kasu', '牡丹のカス', ''), C(6, 'd', 'kasu', '牡丹のカス', ''),
  C(7, 'a', 'tane', '萩に猪', '🐗', 'ino'), C(7, 'b', 'tan', '萩に短冊', '📜'), C(7, 'c', 'kasu', '萩のカス', ''), C(7, 'd', 'kasu', '萩のカス', ''),
  C(8, 'a', 'hikari', '芒に月', '🌕', 'tsuki'), C(8, 'b', 'tane', '芒に雁', '🪽'), C(8, 'c', 'kasu', '芒のカス', ''), C(8, 'd', 'kasu', '芒のカス', ''),
  C(9, 'a', 'tane', '菊に盃', '🍶', 'sake'), C(9, 'b', 'tan', '菊に青短', '🔷', 'ao'), C(9, 'c', 'kasu', '菊のカス', ''), C(9, 'd', 'kasu', '菊のカス', ''),
  C(10, 'a', 'tane', '紅葉に鹿', '🦌', 'shika'), C(10, 'b', 'tan', '紅葉に青短', '🔷', 'ao'), C(10, 'c', 'kasu', '紅葉のカス', ''), C(10, 'd', 'kasu', '紅葉のカス', ''),
  C(11, 'a', 'hikari', '柳に雨', '☂️', 'ame'), C(11, 'b', 'tane', '柳に燕', '🐦‍⬛'), C(11, 'c', 'tan', '柳に短冊', '📜'), C(11, 'd', 'kasu', '柳に雷', '⚡'),
  C(12, 'a', 'hikari', '桐に鳳凰', '🦚', 'houou'), C(12, 'b', 'kasu', '桐のカス', ''), C(12, 'c', 'kasu', '桐のカス', ''), C(12, 'd', 'kasu', '桐のカス', ''),
];
export const CARD = Object.fromEntries(CARDS.map(c => [c.id, c]));
export const TYPE_LABEL = { hikari: '光', tane: 'タネ', tan: '短冊', kasu: 'カス' };
export const TYPE_VALUE = { hikari: 20, tane: 10, tan: 5, kasu: 1 };

// 取った札から役を数える
export function yakuOf(ids) {
  const cs = ids.map(id => CARD[id]);
  const has = tag => cs.some(c => c.tag === tag);
  const n = type => cs.filter(c => c.type === type).length;
  const out = [];
  const lights = n('hikari');
  const rain = has('ame');
  if (lights === 5) out.push(['五光', 10]);
  else if (lights === 4 && !rain) out.push(['四光', 8]);
  else if (lights === 4) out.push(['雨四光', 7]);
  else if (lights === 3 && !rain) out.push(['三光', 5]);
  if (has('maku') && has('sake')) out.push(['花見で一杯', 5]);
  if (has('tsuki') && has('sake')) out.push(['月見で一杯', 5]);
  if (has('ino') && has('shika') && has('cho')) out.push(['猪鹿蝶', 5]);
  if (cs.filter(c => c.tag === 'aka').length === 3) out.push(['赤短', 5]);
  if (cs.filter(c => c.tag === 'ao').length === 3) out.push(['青短', 5]);
  if (n('tane') >= 5) out.push([`タネ（${n('tane')}枚）`, n('tane') - 4]);
  if (n('tan') >= 5) out.push([`タン（${n('tan')}枚）`, n('tan') - 4]);
  if (n('kasu') >= 10) out.push([`カス（${n('kasu')}枚）`, n('kasu') - 9]);
  return out;
}
export const yakuPoints = ids => yakuOf(ids).reduce((s, [, p]) => s + p, 0);
