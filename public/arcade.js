/* Game shelf: links every game to the others, and adds math bonuses and screen breaks.
   The same file lives in each game's repo. Change it in one, then copy it to the rest.

   A game calls Arcade.init({
     id,            // key in GAMES
     bonus,         // what a bonus gives, in words: "a full smash meter"
     reward(),      // hand the bonus over; return false if there is no run to give it to yet
     pause(),       // stop the game; return true if it was running and should be resumed
     resume(),
     safe(),        // true when a break may start without spoiling anything
     muted(),       // true when the player turned sound off
     upgrades       // [{ id, name, line }], each with 5 levels, earned by answering questions
   })
   Arcade.claim()          when a run starts, to collect bonuses earned from a menu
   Arcade.moment(title, done, asks)  ask at a natural stop; done(2) first try, done(1) worked it out, done(0) not asked
   Arcade.power(o, done)   one question the player chose, to boost what they do next; same results as moment.
                           o.asks: [{ a, b, ask }] are subtractions from the game itself, used when they suit the player's step;
                           the one that was used is passed to done as its second argument
   Arcade.rescue(o, done)  offer to answer three questions to keep going; done(true or false)
   Arcade.level(id)        how many levels of an upgrade are earned */
(() => {
'use strict';
const VERSION = 4, HOST = 'https://vcpmark.github.io/', KEY = 'arcade';
const GAMES = {
  smash: { name: 'Notorious Smash 27', line: 'One-thumb football', path: 'NFL_Smash_27/', icon: 'icons/icon-192.png', tint: '#ff4d2e' },
  day: { name: 'Daybreak', line: 'Race at sunrise', path: 'Daybreak/', icon: 'icons/icon-192.png', tint: '#ffb347' },
  hog: { name: 'Groundhog Arena 2070', line: 'Defend the backyard', path: 'UTowerDefense/arena.html', icon: '../UTowerDefense/assets/icons/icon-192.png', tint: '#5eead4' },
  farm: { name: 'Farm Friends', line: 'Be any animal on the farm', path: 'cow-farming/', icon: 'icons/icon-192.png', tint: '#7cc36a' },
  cube: { name: 'Cube Paths', line: 'Learn to solve the cube', path: 'cube-paths/', tint: '#176c59' }
};
const CLASSICS = [['Motato', 'motato.html'], ['Motato Towers', 'go.html'], ['WebGL Towers', 'towers.html']];

/* ---------- saved state, shared by every game on this address ---------- */
const FRESH = { play: 0, seen: 0, every: 20, len: 1, until: 0, began: 0, stars: 0, focus: 'sub', ask: 1, turn: 0, ups: {}, math: {}, taught: {}, owed: {} };
let mem = {};
const load = () => { try { mem = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { } return { ...FRESH, ...mem }; };
const save = patch => { const s = { ...load(), ...patch }; mem = s; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { } return s; };

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = a => a[rnd(0, a.length - 1)];
const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- second grade math ---------- */
// Four choices: the answer plus the slips a second grader really makes.
function choices(a, near, unit = '') {
  const set = new Set([a]);
  for (const n of mix([...new Set(near)])) if (set.size < 4 && n >= 0 && n !== a) set.add(n);
  for (let k = 1; set.size < 4; k++) { if (!set.has(a + k)) set.add(a + k); else if (a - k >= 0) set.add(a - k); }
  return mix([...set]).map(n => String(n) + unit);
}
const tens = n => Math.floor(n / 10), ones = n => n % 10;
const dots = (r, c) => `<svg viewBox="0 0 ${c * 24} ${r * 24}" style="max-height:${r * 26}px" role="img" aria-label="${r} rows of ${c} dots">` + Array.from({ length: r * c }, (_, i) => `<circle cx="${i % c * 24 + 12}" cy="${Math.floor(i / c) * 24 + 12}" r="8.5" fill="#e2603f"/>`).join('') + '</svg>';
function blocks(h, t, o, ct = 0, co = 0) { // base-ten blocks: flats, rods and cubes; ct and co are how many rods and cubes are crossed out
  let x = 2, s = '';
  const cell = (X, Y, w, hh, col, off) => `<rect x="${X}" y="${Y}" width="${w}" height="${hh}" rx="1.5" fill="${col}" stroke="#fff8e7" stroke-width="1"${off ? ' opacity=".28"' : ''}/>` + (off ? `<path d="M${X} ${Y}l${w} ${hh}M${X + w} ${Y}l${-w} ${hh}" stroke="#17384f" stroke-width="1.3"/>` : '');
  for (let i = 0; i < h; i++, x += 44) { s += cell(x, 6, 40, 40, '#2f7fc1'); for (let k = 1; k < 10; k++) s += `<path d="M${x + k * 4} 6v40M${x} ${6 + k * 4}h40" stroke="#fff8e766" stroke-width=".7"/>`; }
  for (let i = 0; i < t; i++, x += 9) { s += cell(x, 6, 7, 40, '#2b9d68', i >= t - ct); for (let k = 1; k < 10; k++) s += `<path d="M${x} ${6 + k * 4}h7" stroke="#fff8e799" stroke-width=".7"/>`; }
  x += 5; for (let i = 0; i < o; i++) s += cell(x + Math.floor(i / 5) * 9, 38 - i % 5 * 8, 7, 7, '#e2603f', i >= o - co);
  x = Math.max(x + Math.ceil(o / 5) * 9, 60);
  return `<svg viewBox="0 0 ${x + 2} 50" style="max-height:100px" role="img" aria-label="${h ? h + ' hundreds, ' : ''}${t} tens and ${o} ones${ct || co ? `, with ${ct} tens and ${co} ones crossed out` : ''}">${s}</svg>`;
}
function counters(n, off = 0, extra = 0) { // dots in rows of ten: `off` crossed out, `extra` in a second color
  const all = n + extra, rows = Math.ceil(all / 10);
  return `<svg viewBox="0 0 240 ${rows * 24}" style="max-height:${rows * 30}px" role="img" aria-label="${n} dots${off ? `, ${off} crossed out` : ''}${extra ? ` and ${extra} more` : ''}">` + Array.from({ length: all }, (_, i) => { const x = i % 10 * 24 + 12, y = Math.floor(i / 10) * 24 + 12, no = i >= n - off && i < n; return `<circle cx="${x}" cy="${y}" r="8.5" fill="${i >= n ? '#2f7fc1' : '#e2603f'}"${no ? ' opacity=".28"' : ''}/>` + (no ? `<path d="M${x - 7} ${y - 7}l14 14M${x + 7} ${y - 7}l-14 14" stroke="#17384f" stroke-width="2.2" stroke-linecap="round"/>` : ''); }).join('') + '</svg>';
}
function hops(from, list, hide) { // jumps along a number line; `hide` keeps the landing spot secret
  const pts = [from]; for (const d of list) pts.push(pts[pts.length - 1] + d);
  const lo = Math.min(...pts), hi = Math.max(...pts), X = n => 24 + (n - lo) / (hi - lo || 1) * 212;
  let s = '<path d="M8 62H252" stroke="#17384f" stroke-width="2.5" stroke-linecap="round"/>';
  list.forEach((d, i) => { const a = X(pts[i]), b = X(pts[i + 1]), m = (a + b) / 2, k = b < a ? 1 : -1; s += `<path d="M${a} 58Q${m} 14 ${b} 58" fill="none" stroke="#e2603f" stroke-width="3"/><path d="M${b + 7 * k} 50L${b} 58L${b - 1 * k} 47" fill="none" stroke="#e2603f" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><text x="${m}" y="24" text-anchor="middle" font-size="15" font-weight="800" fill="#c2452a">${d < 0 ? '−' : '+'}${Math.abs(d)}</text>`; });
  pts.forEach((n, i) => { s += `<path d="M${X(n)} 57v10" stroke="#17384f" stroke-width="2.5"/><text x="${X(n)}" y="84" text-anchor="middle" font-size="16" font-weight="800" fill="#17384f">${hide && i === pts.length - 1 && i ? '?' : n}</text>`; });
  return `<svg viewBox="0 0 260 90" style="max-height:130px" role="img" aria-label="Number line from ${from}">${s}</svg>`;
}
// Pictures that walk through one problem. With `tell`, the last one gives the answer.
function showSub(a, b, tell) {
  const oa = ones(a), ob = ones(b), ta = tens(a), tb = tens(b), end = tell ? ` So ${a} − ${b} = ${a - b}.` : '';
  if (a <= 10 || (a < 20 && b <= oa)) return [[counters(a), `Start with ${a}.`], [counters(a, b), `Take away ${b}. Count what's left.${end}`]];
  if (a < 20) return [[hops(a, [-oa]), `Start at ${a}. Hop back ${oa} to get to 10.`], [hops(a, [-oa, 10 - (a - b) > 0 ? -(b - oa) : 0], !tell), `You need to take away ${b}, and you did ${oa}. Hop back ${b - oa} more.${end}`]];
  if (!ob && !oa) return [[blocks(0, ta, 0), `${a} is ${ta} tens.`], [blocks(0, ta, 0, tb), `Take away ${tb} ${tb === 1 ? 'ten' : 'tens'}. Count the tens that are left.${end}`]];
  const take = `${tb ? ` Then take away ${tb} ${tb === 1 ? 'ten' : 'tens'}.` : ''} Count what's left.${end}`;
  if (ob <= oa) return [[blocks(0, ta, oa), `${a} is ${ta} tens and ${oa} ones.`], [blocks(0, ta, oa, tb, ob), `Take away ${ob} ${ob === 1 ? 'one' : 'ones'}.${take}`]];
  return [[blocks(0, ta, oa), `${a} is ${ta} tens and ${oa} ones. You need to take away ${ob} ones, and ${oa ? `there ${oa === 1 ? 'is' : 'are'} only ${oa}` : 'there aren\'t any'}.`],
    [blocks(0, ta - 1, oa + 10), `Trade one ten for 10 ones. Now it's ${ta - 1} ${ta === 2 ? 'ten' : 'tens'} and ${oa + 10} ones. It's still ${a}.`],
    [blocks(0, ta - 1, oa + 10, tb, ob), `Now take away ${ob} ones.${take}`]];
}
function showAdd(a, b, tell) {
  const end = tell ? ` So ${a} + ${b} = ${a + b}.` : '';
  if (a + b <= 10) return [[counters(a), `Start with ${a}.`], [counters(a, 0, b), `Add ${b} more. Count them all.${end}`]];
  if (a < 10 && b < 10) return [[hops(a, [10 - a]), `Start at ${a}. Hop ${10 - a} to get to 10.`], [hops(a, a + b > 10 ? [10 - a, a + b - 10] : [10 - a], !tell), `You need ${b} in all, so hop ${a + b - 10} more.${end}`]];
  const T = b - ones(b), O = ones(b);
  return [[hops(a, [T]), `Start at ${a}. Hop ${T} for the tens.`], ...(O ? [[hops(a, [T, O], !tell), `Now hop ${O} for the ones.${end}`]] : tell ? [[hops(a, [T]), end.trim()]] : [])];
}
function clock(h, m) {
  const pt = (deg, r) => [50 + Math.sin(deg * Math.PI / 180) * r, 50 - Math.cos(deg * Math.PI / 180) * r];
  let s = '<circle cx="50" cy="50" r="47" fill="#fff" stroke="#17384f" stroke-width="4"/>';
  for (let i = 0; i < 60; i++) { const a = pt(i * 6, 44), b = pt(i * 6, i % 5 ? 42 : 40); s += `<path d="M${a}L${b}" stroke="#17384f" stroke-width="${i % 5 ? .7 : 1.6}"/>`; }
  for (let i = 1; i < 13; i++) { const [x, y] = pt(i * 30, 33); s += `<text x="${x}" y="${y + 3.4}" text-anchor="middle" font-size="10" font-weight="700" fill="#17384f">${i}</text>`; }
  const hh = pt(h % 12 * 30 + m / 2, 20), mm = pt(m * 6, 36);
  return `<svg viewBox="0 0 100 100" style="max-height:170px" role="img" aria-label="A clock">${s}<path d="M50 50L${hh}" stroke="#e2603f" stroke-width="5" stroke-linecap="round"/><path d="M50 50L${mm}" stroke="#2f7fc1" stroke-width="3" stroke-linecap="round"/><circle cx="50" cy="50" r="3.5" fill="#17384f"/></svg>`;
}
const COINS = [[25, 'quarter', 27, '#c3ccd2'], [10, 'dime', 18, '#d3dade'], [5, 'nickel', 23, '#b4bec5'], [1, 'penny', 20, '#d08a55']];
const coinArt = list => '<div class="coins">' + list.map(i => { const [v, n, r, c] = COINS[i]; return `<span style="width:${r * 2}px;height:${r * 2}px;background:${c}" role="img" aria-label="${n}">${v}¢</span>`; }).join('') + '</div>';
const STORY = {
  smash: [(a, b) => [`The runner gains ${a} yards, then ${b} more. How many yards in all?`, 1], (a, b) => [`There are ${a} fans in a row. ${b} go to get snacks. How many are left?`, -1]],
  day: [(a, b) => [`You pass ${a} trees on lap one and ${b} on lap two. How many trees in all?`, 1], (a, b) => [`The race is ${a} miles. You have driven ${b}. How many miles are left?`, -1]],
  hog: [(a, b) => [`The groundhog digs up ${a} carrots, then ${b} more. How many carrots now?`, 1], (a, b) => [`${a} pests come over the fence. ${b} run away. How many are left?`, -1]],
  farm: [(a, b) => [`The hens lay ${a} eggs on Monday and ${b} on Tuesday. How many eggs in all?`, 1], (a, b) => [`There are ${a} sheep in the field. ${b} go into the barn. How many are still outside?`, -1]],
  cube: [(a, b) => [`You make ${a} turns, rest, then make ${b} more. How many turns in all?`, 1], (a, b) => [`Your puzzle needs ${a} turns. You have made ${b}. How many turns are left?`, -1]]
};
// Each path goes from easiest to hardest. A step is [name, () => [a, b]].
const SUB = [
  ['Taking away within 10', () => { const a = rnd(3, 10); return [a, rnd(1, a - 1)]; }],
  ['Taking away from teens', () => { const a = rnd(12, 19); return [a, rnd(1, ones(a))]; }],
  ['Going back past 10', () => { const a = rnd(11, 17); return [a, rnd(ones(a) + 1, 9)]; }],
  ['Taking away tens', () => { const a = rnd(3, 9); return [a * 10, rnd(1, a - 1) * 10]; }],
  ['Big number, small take away', () => { const t = rnd(2, 9), o = rnd(2, 9); return [t * 10 + o, rnd(1, o)]; }],
  ['Two-digit numbers', () => { const t = rnd(3, 9), o = rnd(2, 9); return [t * 10 + o, rnd(1, t - 1) * 10 + rnd(1, o)]; }],
  ['Trading a ten', () => { const o = rnd(0, 7); return [rnd(2, 9) * 10 + o, rnd(o + 1, 9)]; }],
  ['Two digits with a trade', () => { const t = rnd(3, 9), o = rnd(0, 7); return [t * 10 + o, rnd(1, t - 2) * 10 + rnd(o + 1, 9)]; }]];
const ADD = [
  ['Adding within 10', () => { const a = rnd(1, 8); return [a, rnd(1, 10 - a)]; }],
  ['Adding past 10', () => { const a = rnd(3, 9); return [a, rnd(11 - a, 9)]; }],
  ['Adding tens', () => { const a = rnd(1, 7); return [a * 10, rnd(1, 9 - a) * 10]; }],
  ['Adding two-digit numbers', () => { const o = rnd(1, 7), t = rnd(1, 6); return [t * 10 + o, rnd(1, 8 - t) * 10 + rnd(1, 9 - o)]; }],
  ['Adding with a trade', () => { const o = rnd(3, 9), t = rnd(1, 6); return [t * 10 + o, rnd(1, 8 - t) * 10 + rnd(10 - o, 9)]; }]];
const nearSum = (a, b) => [a + b + 1, a + b - 1, a + b + 10, a + b - 10, (tens(a) + tens(b)) * 10 + (ones(a) + ones(b)) % 10];
const nearDiff = (a, b) => [a - b + 1, a - b - 1, a - b + 10, a - b - 10, Math.abs(tens(a) - tens(b)) * 10 + Math.abs(ones(a) - ones(b))];
const flip = (a, b) => Math.abs(tens(a) - tens(b)) * 10 + Math.abs(ones(a) - ones(b)); // the "smaller from bigger" slip
const story = (up, a, b) => pick([STORY[game] || STORY.farm])[up ? 0 : 1](a, b)[0];
const withFlip = (o, a, b) => { const f = flip(a, b); if (a > 20 && ones(a) < ones(b) && !o.includes(String(f))) o[o.findIndex(x => x !== String(a - b))] = String(f); return o; };
const subFrom = (a, b, told) => ({ ask: told || `${a} − ${b} = ?`, say: told ? '' : `What is ${a} minus ${b}?`, a: a - b, opts: withFlip(choices(a - b, nearDiff(a, b)), a, b), steps: tell => showSub(a, b, tell), slip: ones(a) < ones(b) && a > 20 ? [String(flip(a, b)), `Watch the ones. You can't flip ${ones(a)} − ${ones(b)} around.`] : 0, big: !told });
const subQ = L => { const [a, b] = SUB[L][1](); return subFrom(a, b, a > 1 && b > 1 && Math.random() < .25 ? story(0, a, b) : ''); };
// Which step a subtraction belongs to.
const subStep = (a, b) => a <= 10 ? 0 : a < 20 ? (b <= ones(a) ? 1 : 2) : !ones(a) && !ones(b) ? 3 : (ones(b) <= ones(a) ? 4 : 6) + (b > 9 ? 1 : 0);
const addQ = L => { const [a, b] = ADD[L][1](), told = a > 1 && b > 1 && Math.random() < .25; return { ask: told ? story(1, a, b) : `${a} + ${b} = ?`, say: told ? '' : `What is ${a} plus ${b}?`, a: a + b, opts: choices(a + b, nearSum(a, b)), steps: tell => showAdd(a, b, tell), big: !told }; };
// name, step names (or how many steps), and the question maker. Steps count from 0.
const SKILLS = {
  sub: ['Subtracting', SUB.map(x => x[0]), subQ],
  add: ['Adding', ADD.map(x => x[0]), addQ],
  gap: ['Missing numbers', 3, L => { const [a, b] = ADD[[0, 1, 3][L]][1](); return { ask: `${a} + ? = ${a + b}`, say: `${a} plus what number makes ${a + b}?`, a: b, opts: choices(b, [b + 1, b - 1, b + 10, b - 10, a + b]), hint: `Start at ${a}. How far is it up to ${a + b}? That's the same as ${a + b} − ${a}.`, big: 1 }; }],
  place: ['Tens and ones', 3, L => { L++; const h = L === 1 ? 0 : rnd(1, L === 2 ? 3 : 5), t = rnd(1, 9), o = rnd(1, 9), n = h * 100 + t * 10 + o; return { ask: 'What number do the blocks show?', art: blocks(h, t, o), a: n, opts: choices(n, [h * 100 + o * 10 + t, n + 10, n - 10, n + 1, h ? n + 100 : n - 1]), hint: `${h ? 'Each big square is 100. ' : ''}Each stick is 10. Each small cube is 1.` }; }],
  skip: ['Skip counting', 3, L => { L++; const s = L === 1 ? pick([2, 5, 10]) : pick([5, 10, 100]), from = s === 100 ? rnd(1, 5) * 100 : L === 3 && s === 10 ? rnd(11, 60) : s * rnd(1, 9), at = rnd(2, 3), seq = [0, 1, 2, 3, 4].map(i => from + i * s), a = seq[at]; return { ask: seq.map((n, i) => i === at ? '?' : n).join(', '), say: 'What number is missing? ' + seq.map((n, i) => i === at ? 'blank' : n).join(', '), a, opts: choices(a, [a + s, a - s, a + 1, a - 1]).map(String), hint: `Count by ${s}s.`, big: 1 }; }],
  even: ['Odd and even', 2, L => { L++; const n = L === 1 ? rnd(3, 20) : rnd(11, 99); return { ask: `Is ${n} odd or even?`, art: n <= 20 ? pairs(n) : '', a: n % 2 ? 'Odd' : 'Even', opts: ['Odd', 'Even'], hint: `Even numbers split into pairs with none left over. Look at the ones digit: ${ones(n)}.` }; }],
  rows: ['Rows and columns', 3, L => { L++; const r = rnd(2, L === 1 ? 3 : 5), c = rnd(2, 5), n = r * c; return { ask: `${r} rows of ${c}. How many dots?`, art: dots(r, c), a: n, opts: choices(n, [n + c, n - c, r + c, n + 1]), hint: `Add each row: ${Array(r).fill(c).join(' + ')}.` }; }],
  clock: ['Telling time', 3, L => { L++; const h = rnd(1, 12), m = L === 1 ? pick([0, 30]) : L === 2 ? pick([0, 15, 30, 45]) : rnd(0, 11) * 5, f = (x, y) => `${(x + 11) % 12 + 1}:${String(y).padStart(2, '0')}`, set = new Set([f(h, m)]); for (const w of mix([f(h + 1, m), f(h - 1, m), f(h, (m + 30) % 60), f(m / 5 || 12, h % 12 * 5), f(h, (m + 5) % 60)])) if (set.size < 4) set.add(w); return { ask: 'What time is it?', art: clock(h, m), a: f(h, m), opts: mix([...set]), hint: 'The short red hand shows the hour. For the long blue hand, count by 5s from the 12.' }; }],
  coins: ['Counting money', 3, L => { L++; const list = [], n = rnd(2, L + 2); for (let i = 0; i < n; i++) list.push(L === 1 ? rnd(1, 3) : rnd(0, 3)); list.sort((x, y) => x - y); const v = list.reduce((s, i) => s + COINS[i][0], 0); return { ask: 'How much money is this?', art: coinArt(list), a: v + '¢', opts: choices(v, [v + 5, v - 5, v + 1, v + 10, v - 1], '¢'), hint: 'Start with the biggest coin and count on.' }; }],
  more: ['Comparing numbers', 2, L => { L++; let a = L === 1 ? rnd(11, 99) : rnd(101, 899), b = pick([a + pick([-10, 10, -1, 1, 9]), L === 1 ? tens(a) + ones(a) * 10 : Math.floor(a / 100) * 100 + ones(a) * 10 + tens(a) % 10, a]); return { ask: `${a}  ?  ${b}`, say: `Is ${a} greater than, less than, or equal to ${b}?`, a: a > b ? '>' : a < b ? '<' : '=', opts: ['<', '=', '>'], hint: 'Compare the biggest place first. The open side of the sign faces the bigger number.', big: 1 }; }],
  share: ['Equal shares', 1, () => { const n = pick([2, 3, 4]), w = { 2: 'halves', 3: 'thirds', 4: 'fourths' }; return { ask: 'This bar is cut into equal parts. What are they called?', art: `<svg viewBox="0 0 240 60" style="max-height:74px" role="img" aria-label="A bar in ${n} equal parts">` + Array.from({ length: n }, (_, i) => `<rect x="${2 + i * 236 / n}" y="2" width="${236 / n}" height="56" fill="${i ? '#fff' : '#ffc83d'}" stroke="#17384f" stroke-width="3"/>`).join('') + '</svg>', a: w[n], opts: ['halves', 'thirds', 'fourths'], hint: `Count the parts. There are ${n}.` }; }]
};
function pairs(n) { const c = Math.ceil(n / 2); return `<svg viewBox="0 0 ${c * 24} 48" style="max-height:60px" role="img" aria-label="${n} dots in pairs">` + Array.from({ length: n }, (_, i) => `<circle cx="${Math.floor(i / 2) * 24 + 12}" cy="${i % 2 * 24 + 12}" r="8.5" fill="#e2603f"/>`).join('') + '</svg>'; }

/* ---------- what they know ----------
   math[skill] = { at: current step, log: [recent first tries on each step, 1 or 0] }.
   Four right in a row, or five of the last six, and a step is known. */
const stepsOf = k => typeof SKILLS[k][1] === 'number' ? SKILLS[k][1] : SKILLS[k][1].length;
const stepName = (k, L) => typeof SKILLS[k][1] === 'number' ? SKILLS[k][0] : SKILLS[k][1][L];
const known = log => { log = log || []; const t = log.slice(-4), x = log.slice(-6); return t.length === 4 && !t.includes(0) || x.length === 6 && x.reduce((a, b) => a + b) >= 5; };
const got = (s, k) => s.math[k] || { at: 0, log: [] };
const knows = (s, k, L) => known(got(s, k).log[L]);
const finished = (s, k) => knows(s, k, stepsOf(k) - 1) && got(s, k).at === stepsOf(k) - 1;
const shaky = (s, k) => { const m = got(s, k), l = m.log[m.at] || []; return l.length ? 1 - l.reduce((a, b) => a + b) / l.length : .4; };
function mark(k, L, ok) { // returns 'up' when a new step opens
  const s = load(), m = { at: got(s, k).at, log: got(s, k).log.slice() }, was = known(m.log[L]); let r = '';
  m.log[L] = [...(m.log[L] || []), ok ? 1 : 0].slice(-8);
  if (L === m.at) {
    if (known(m.log[L])) { if (!was) r = 'up'; if (m.at < stepsOf(k) - 1) m.at++; }
    else if (m.at && m.log[L].length >= 4 && m.log[L].slice(-4).reduce((a, b) => a + b) <= 1) { m.log[L] = []; m.at--; m.log[m.at] = (m.log[m.at] || []).slice(-2); } // too hard: firm up the step before
  }
  save({ math: { ...s.math, [k]: m }, stars: s.stars + (ok ? 1 : 0) }); return r;
}
// The skill to work on: the grown-up's choice until it's finished, then whatever is shakiest.
function focusOf(s) {
  if (SKILLS[s.focus] && !finished(s, s.focus)) return s.focus;
  const open = Object.keys(SKILLS).filter(k => !finished(s, k)); return open.length ? open.sort((a, b) => shaky(s, b) - shaky(s, a))[0] : pick(Object.keys(SKILLS));
}
// One easy win, three on the focus skill, then another win or a look at a different skill.
function slot(kind) {
  const s = load(), f = focusOf(s); let k = f, L = got(s, f).at;
  if (kind !== 'focus') {
    const sure = []; for (const q in SKILLS) for (let i = 0; i < stepsOf(q); i++) if (knows(s, q, i)) sure.push([q, i]);
    if (!sure.length) sure.push(['add', 0], ['even', 0], ['share', 0]); if (f === 'sub' && got(s, 'sub').at) sure.push(['sub', got(s, 'sub').at - 1]);
    [k, L] = pick(sure);
    if (kind === 'mix' && Math.random() < .5) { const other = Object.keys(SKILLS).filter(q => q !== f && !finished(s, q)); if (other.length) { k = pick(other); L = got(s, k).at; } }
  }
  const q = SKILLS[k][2](L); return { ...q, k, L, a: String(q.a), opts: q.opts.map(String), focus: kind === 'focus' };
}

/* ---------- screen ---------- */
const MOVES = ['Stand up and reach for the sky', 'Do 10 jumping jacks', 'March in place and count by 5s to 100', 'Touch your toes, slowly', 'Take 10 big steps and count by 2s', 'Roll your shoulders 10 times', 'Get a drink of water', 'Balance on one foot, then the other', 'Shake out your hands and wrists', 'Take 5 slow, deep breaths'];
const CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
#w{position:fixed;inset:0;z-index:2147483000;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;background:#17384f;color:#fff8e7;font:500 17px/1.4 ui-rounded,"SF Pro Rounded","Avenir Next","Segoe UI",system-ui,sans-serif;-webkit-user-select:none;user-select:none}
#p{min-height:100%;width:100%;max-width:520px;margin:auto;display:flex;flex-direction:column;gap:14px;padding:max(env(safe-area-inset-top),16px) max(env(safe-area-inset-right),18px) max(env(safe-area-inset-bottom),18px) max(env(safe-area-inset-left),18px)}
header{display:flex;align-items:center;gap:10px;min-height:44px}header h2{flex:1}
h2{font-size:28px;line-height:1.1;font-weight:800;letter-spacing:-.01em;text-wrap:balance}
button,a{font:inherit;color:inherit;text-decoration:none;cursor:pointer;touch-action:manipulation}
button{border:0;background:none}
button:focus-visible,a:focus-visible,select:focus-visible{outline:3px solid #ffc83d;outline-offset:3px}
.x{width:44px;height:44px;border-radius:50%;background:#fff8e71f;display:grid;place-items:center;flex:none}
.x svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
.star{font-weight:800;color:#ffc83d;white-space:nowrap;font-variant-numeric:tabular-nums}
.list{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}.g.up{padding:12px 16px;width:100%}.up:disabled{opacity:.6}.up .pips i{width:auto;height:7px;flex:1;border-radius:4px;background:#fff8e72b}.up .pips i.d{background:#ffc83d}
.g{display:flex;align-items:center;gap:14px;padding:9px 14px 9px 9px;border-radius:18px;background:#fff8e714}
.g:active{background:#fff8e72b}
.g i{width:54px;height:54px;border-radius:13px;flex:none;display:grid;place-items:center;font:800 24px/1 inherit;font-style:normal;color:#17384f;background:var(--t) center/cover;overflow:hidden}
.g i img{width:100%;height:100%;display:block}.g i svg{width:34px;height:34px;fill:none;stroke:#fff8e7;stroke-width:1.7;stroke-linejoin:round}
.g b{display:block;font-weight:750;line-height:1.2}.g span{font-size:15px;color:#c3d3da}
.g.here{outline:2px solid #ffc83d}
.go{min-height:58px;padding:10px 18px;border-radius:18px;background:#ffc83d;color:#2b1d00;font-size:20px;font-weight:800;width:100%}
.go.b{background:#fff8e71f;color:#fff8e7;font-size:17px;min-height:50px;font-weight:700}
.two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dim{color:#c3d3da;font-size:15px}.dim a{text-decoration:underline;padding:6px 0;display:inline-block}
.tiny{min-height:44px;color:#c3d3da;font-size:15px;text-decoration:underline;align-self:center;padding:0 12px}
.card{background:#fff8e7;color:#17384f;border-radius:22px;padding:18px;display:grid;gap:12px;justify-items:center;text-align:center}
.card svg{width:100%;height:auto;display:block}
.ask{font-size:21px;font-weight:700;line-height:1.3;text-wrap:balance}.ask.big{font-size:36px;font-weight:800;white-space:pre-wrap;font-variant-numeric:tabular-nums}
.say{width:44px;height:44px;border-radius:50%;background:#17384f14;display:grid;place-items:center}.say svg{width:22px;height:22px;fill:none;stroke:#17384f;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.opts{display:grid;grid-template-columns:1fr 1fr;gap:10px}.opts.n3{grid-template-columns:repeat(3,1fr)}
.opts button{min-height:66px;border-radius:18px;background:#fff8e7;color:#17384f;font-size:26px;font-weight:800;font-variant-numeric:tabular-nums}
.opts.n3 button{font-size:21px}
.opts button.no{background:#fff8e71f;color:#9fb4be}.opts button.yes{background:#49c98a;color:#06301c}
.quiz{display:grid;gap:14px}
.note{min-height:48px;font-size:17px;text-align:center;text-wrap:balance}
.pips{display:flex;gap:7px;flex:1}.pips i{height:10px;flex:1;border-radius:5px;background:#fff8e72b}.pips i.d{background:#ffc83d}.pips i.h{background:#7fb6cf}
.coins{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center}.coins span{border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:14px;color:#1c2b33;box-shadow:inset 0 0 0 2.5px #0003}
.mid{flex:1;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:16px}
.ring{position:relative;width:190px;height:190px}.ring svg{width:100%;height:100%;transform:rotate(-90deg)}.ring circle{fill:none;stroke-width:12}.ring b{position:absolute;inset:0;display:grid;place-items:center;font-size:54px;font-weight:800;font-variant-numeric:tabular-nums}
.act{font-size:27px;font-weight:800;line-height:1.2;min-height:66px;text-wrap:balance;max-width:16em}
.set{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:52px;border-bottom:1px solid #fff8e722}
select{font:inherit;font-weight:700;color:#17384f;background:#fff8e7;border:0;border-radius:12px;padding:10px 12px;min-height:44px}
input{-webkit-user-select:text;user-select:text;font:inherit;font-size:24px;font-weight:800;text-align:center;width:130px;min-height:54px;border:0;border-radius:14px;color:#17384f;background:#fff8e7}
table{width:100%;border-collapse:collapse;font-size:16px}td{padding:6px 0;border-bottom:1px solid #fff8e722}td:last-child{text-align:right;font-variant-numeric:tabular-nums}
@media (orientation:landscape) and (max-height:560px){
 #p{max-width:860px;gap:10px;padding-top:max(env(safe-area-inset-top),10px);padding-bottom:max(env(safe-area-inset-bottom),10px)}
 .list{grid-template-columns:1fr 1fr}.quiz{grid-template-columns:1fr 1fr;gap:12px;flex:1;align-items:center}.quiz .card{align-self:stretch;align-content:center}
 .card svg{max-height:150px!important}.say svg{max-height:none!important}.mid{flex-direction:row;gap:30px}.mid>div{max-width:420px}.ring{width:160px;height:160px;flex:none}.act{text-align:left}
}
#fab{position:fixed;right:max(env(safe-area-inset-right),12px);bottom:max(env(safe-area-inset-bottom),12px);z-index:2147482000;min-height:46px;padding:0 18px;border-radius:23px;background:#ffc83d;color:#2b1d00;font:800 16px/1 ui-rounded,system-ui,sans-serif;box-shadow:0 3px 12px #0006}`;
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const EAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zM17 9q2 3 0 6M20 6.5q4 5.5 0 11"/></svg>';
let game = '', opt = {}, root, wrap, pane, open = '', held = false, shownAt = 0, timer = 0, ac;

function build() {
  if (root) return;
  const host = document.createElement('div'); host.id = 'arcade'; document.body.append(host);
  root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${CSS}</style><div id="w" hidden role="dialog" aria-modal="true"><div id="p"></div></div>`;
  wrap = root.getElementById('w'); pane = root.getElementById('p');
  // Games listen on the document for drags; keep ours to ourselves so this screen can scroll.
  for (const t of ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'contextmenu']) wrap.addEventListener(t, e => e.stopPropagation(), { passive: true });
  wrap.addEventListener('click', e => { if (e.timeStamp - shownAt < 350) { e.stopPropagation(); e.preventDefault(); } }, true); // a tap meant for the game
}
addEventListener('keydown', e => { if (!open) return; e.stopImmediatePropagation(); if (e.key === 'Escape' && open === 'games') close(); }, true);
const on = (id, fn) => { const e = root.getElementById(id); if (e) e.onclick = fn; };
function show(name, html) {
  build(); clearInterval(timer);
  if (!open) { held = !!opt.pause?.(); shownAt = performance.now(); }
  open = name; wrap.hidden = false; pane.innerHTML = html; wrap.scrollTop = 0; wrap.setAttribute('aria-label', name);
  const h = pane.querySelector('h2'); if (h) { h.tabIndex = -1; h.style.outline = 'none'; h.focus({ preventScroll: true }); }
}
function close() {
  if (!open) return; clearInterval(timer); hush(); open = ''; wrap.hidden = true; pane.innerHTML = '';
  if (held) opt.resume?.(); held = false;
}
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const starText = n => `★ ${n}`;

function hush() { try { speechSynthesis.cancel(); } catch { } }
function speak(t) { try { hush(); const u = new SpeechSynthesisUtterance(t.replace(/−/g, ' minus ').replace(/¢/g, ' cents')); u.rate = .9; u.lang = 'en-US'; speechSynthesis.speak(u); } catch { } }
function chime(notes) {
  if (opt.muted?.()) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume();
    notes.forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .13; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.2, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .5); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .55); });
  } catch { }
}

/* ---------- bonuses ---------- */
// Give it now if a run is going, or keep it for the start of the next one.
function pay() {
  let now = false; try { now = opt.reward?.() !== false; } catch { }
  if (!now) { const s = load(); save({ owed: { ...s.owed, [game]: 1 } }); }
  return now;
}
function claim() { const s = load(); if (!s.owed[game]) return false; const o = { ...s.owed }; delete o[game]; save({ owed: o }); return true; }
const bonusLine = now => opt.bonus ? `You earned ${opt.bonus}.${now ? '' : ' It will be waiting when you start.'}` : 'Nice work.';

/* ---------- game shelf ---------- */
function games() {
  const s = load(), cube = '<svg viewBox="0 0 32 32"><path d="M16 2 29 9.5v13L16 30 3 22.5v-13L16 2ZM3 9.5l13 8 13-8M16 17.5V30M9.5 5.7l13 7.7v13M22.5 5.7l-13 7.7v13"/></svg>';
  show('games', `<header><h2>Games</h2><span class="star" aria-label="${s.stars} stars">${starText(s.stars)}</span><button class="x" id="x" aria-label="Close">${X}</button></header>
  <nav class="list">${Object.entries(GAMES).map(([k, g]) => `<a class="g${k === game ? ' here' : ''}" ${k === game && !opt.classic ? 'role="button" tabindex="0" data-here' : `href="${HOST + g.path}"`}><i style="--t:${g.tint}">${g.icon ? `<img alt="" src="${new URL(g.icon, HOST + g.path)}" data-l="${g.name[0]}">` : cube}</i><div><b>${g.name}</b><span>${k === game && !opt.classic ? 'You are here' : g.line}</span></div></a>`).join('')}</nav>
  <div class="two"><button class="go" id="math">${opt.upgrades ? 'Learn and upgrade' : 'Math bonus'}</button><button class="go b" id="brk" style="min-height:58px">Take a break</button></div>
  ${game === 'hog' ? `<p class="dim">Groundhog classics: ${CLASSICS.map(([n, f]) => `<a href="${HOST}UTowerDefense/${f}">${n}</a>`).join(', ')}</p>` : ''}
  <button class="tiny" id="adult">For grown-ups</button>`);
  pane.querySelectorAll('img').forEach(i => i.onerror = () => i.replaceWith(i.dataset.l));
  const here = pane.querySelector('[data-here]'); if (here) { here.onclick = close; here.onkeydown = e => { if (e.key === 'Enter') close(); }; }
  on('x', close); on('math', learn); on('brk', breakTime); on('adult', () => gate(adults, games));
}

/* ---------- math round ---------- */
function lesson(k, L, next, bar) { // watch one before trying
  const q = SKILLS[k][2](L), st = q.steps ? q.steps(true) : null; if (!st) return next();
  const put = i => {
    show('math', `<header><h2 style="font-size:22px">${i ? 'Watch how' : 'Something new'}</h2>${bar.x}</header>
    <div class="quiz"><div class="card"><p class="dim" style="color:#4b6472;font-weight:700">${stepName(k, L)}</p>${st[i][0]}</div><div style="display:grid;gap:12px"><p class="note" style="font-size:19px" aria-live="polite">${st[i][1]}</p><button class="go" id="n">${i < st.length - 1 ? 'Next' : 'Let me try'}</button><button class="go b" id="say2">Read it to me</button></div></div>${bar.skip}`);
    bar.wire(() => put(i)); on('say2', () => speak(st[i][1])); on('n', () => { hush(); i < st.length - 1 ? put(i + 1) : next(); });
  };
  put(0);
}
let lastAsk = '';
// Runs a set of questions. With `skip`, there's no close button, just a grown-up skip that calls it.
function play({ plan, title, skip, quit, given, done }) {
  const res = [], ups = []; let i = 0, first = 0, streak = 0;
  const bar = { x: skip ? '' : `<button class="x" id="x" aria-label="Stop">${X}</button>`, skip: skip ? skipLink : '', wire(back) { on('x', quit || close); on('skip', () => gate(skip, back)); } };
  const step = () => {
    if (i >= plan.length) return done(first, ups);
    let q = !i && given && { ...given }; for (let n = 0; n < 8 && !(given && !i); n++) { q = slot(plan[i]); if (q.ask !== lastAsk) break; } lastAsk = q.ask;
    const id = q.k + q.L, s = load();
    if (q.focus && q.steps && !s.taught[id]) { save({ taught: { ...s.taught, [id]: 1 } }); return lesson(q.k, q.L, () => ask(q), bar); }
    ask(q);
  };
  const ask = q => {
    let tries = 0, wait = 0;
    show('math', `${title ? `<h2 style="font-size:24px">${title}</h2>` : ''}<header><div class="pips" aria-label="Question ${i + 1} of ${plan.length}">${plan.map((_, n) => `<i class="${n < i ? (res[n] ? 'd' : 'h') : ''}"></i>`).join('')}</div>${bar.x}</header>
    <div class="quiz"><div class="card"><div id="art" style="width:100%">${q.art || ''}</div><p class="ask${q.big ? ' big' : ''}">${esc(q.ask)}</p><button class="say" id="say" aria-label="Read it to me">${EAR}</button></div>
    <div><p class="note" id="note" aria-live="polite"></p><button class="tiny" id="more" hidden style="width:100%;color:#ffc83d">Show me the next part</button><div class="opts${q.opts.length === 3 ? ' n3' : ''}">${q.opts.map(o => `<button data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div></div></div>${bar.skip}`);
    const note = root.getElementById('note'), more = root.getElementById('more'), art = root.getElementById('art'); let at = -1; const st = q.steps ? q.steps(false) : null;
    const teach = pre => { at++; art.innerHTML = st[at][0]; note.textContent = pre + st[at][1]; more.hidden = at >= st.length - 1; };
    bar.wire(() => ask(q)); on('say', () => speak(note.textContent || q.say || q.ask)); more.onclick = () => teach('');
    pane.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
      if (performance.now() < wait) return;
      if (b.dataset.o !== q.a) {
        const box = b.parentNode; wait = performance.now() + 1500; box.style.opacity = .45; setTimeout(() => { box.style.opacity = ''; }, 1500); // time to look at the picture before another try
        b.disabled = true; b.className = 'no'; const slip = q.slip && b.dataset.o === q.slip[0] ? q.slip[1] + ' ' : 'Not yet. ';
        if (!tries++) mark(q.k, q.L, false);
        if (!st) note.textContent = slip + q.hint; else if (at < st.length - 1) teach(at < 0 ? slip : 'Not yet. '); else note.textContent = 'Not yet. ' + st[at][1];
        return;
      }
      const ok = !tries; res[i] = ok; first += ok; streak = ok ? streak + 1 : 0; b.className = 'yes'; pane.querySelectorAll('[data-o]').forEach(o => o.disabled = true); more.hidden = true; hush(); chime(ok ? [660, 880] : [660]);
      if (ok && mark(q.k, q.L, true) === 'up') ups.push(stepName(q.k, q.L));
      note.textContent = !ok ? 'You stuck with it and worked it out!' : streak > 2 ? `${streak} in a row!` : q.k === 'sub' ? pick(['You can do subtraction!', 'Yes! Good thinking.', 'You got it!']) : pick(['Yes!', 'You got it!', 'You know this!']);
      timer = setTimeout(() => { if (open === 'math') { i++; step(); } }, ok ? 900 : 1400);
    });
  };
  step();
}
function math() {
  play({ plan: ['win', 'focus', 'focus', 'focus', 'mix'], done(first, ups) {
    const now = pay(), s = load(), f = focusOf(s), n = stepsOf(f), have = Array.from({ length: n }, (_, L) => knows(s, f, L) || L < got(s, f).at); chime([523, 659, 784, 1047]);
    show('done', `<div class="mid"><div style="width:100%"><h2>${ups.length ? 'You learned something new!' : first === 5 ? 'Five for five!' : 'Bonus earned!'}</h2>${ups.length ? `<p style="margin-top:10px;font-weight:700;color:#ffc83d">Now you know: ${ups.join(', ')}</p>` : ''}<p style="margin-top:10px">${bonusLine(now)}</p>
    <p class="dim" style="margin-top:22px">${SKILLS[f][0]}, step ${Math.min(got(s, f).at + 1, n)} of ${n}${typeof SKILLS[f][1] === 'number' ? '' : `: ${stepName(f, got(s, f).at).toLowerCase()}`}</p><div class="pips" style="margin-top:8px;max-width:320px;margin-inline:auto">${have.map(h => `<i class="${h ? 'd' : ''}"></i>`).join('')}</div></div></div><button class="go" id="x">Keep playing</button><button class="go b" id="again">Five more</button>`);
    on('x', close); on('again', math);
  } });
}

/* ---------- learning inside the games ---------- */
let asked = 0;
// The hardest of the game's own subtractions that the player is ready for.
function fitting(asks) {
  const s = load(), at = got(s, 'sub').at; if (focusOf(s) !== 'sub') return null;
  return (asks || []).filter(q => subStep(q.a, q.b) <= at).sort((x, y) => subStep(y.a, y.b) - subStep(x.a, x.b))[0] || null;
}
const asGiven = f => f && (q => ({ ...q, k: 'sub', L: subStep(f.a, f.b), a: String(q.a), opts: q.opts.map(String), focus: true }))(subFrom(f.a, f.b, f.ask));
function moment(title, done, asks) {
  const s = load(); if (open || !s.ask || (s.ask < 1 && ++asked % 2 === 0)) return done(0); // "fewer" asks every other time
  const fit = fitting(asks), end = n => { close(); done(n, n ? fit : null); }; save({ turn: s.turn + 1 });
  play({ title, given: asGiven(fit), plan: s.ask > 1 ? ['focus', 'focus'] : [s.turn % 4 === 3 ? 'win' : 'focus'], skip: () => end(0), done(first, ups) {
    const n = first ? 2 : 1; if (!ups.length) return end(n);
    chime([523, 659, 784, 1047]); show('done', `<div class="mid"><div><h2>You learned something new!</h2><p style="margin-top:12px;font-weight:700;color:#ffc83d">Now you know: ${ups.join(', ')}</p></div></div><button class="go" id="x">Keep playing</button>`); on('x', () => end(n));
  } });
}
function power(o, done) {
  if (open) return done(0);
  const fit = fitting(o.asks), end = n => { close(); done(n, n ? fit : null); };
  play({ title: o.title, plan: ['focus'], given: asGiven(fit), quit: () => end(0), done: first => end(first ? 2 : 1) });
}
function rescue(o, done) {
  if (open || !load().ask) return done(false);
  const end = ok => { close(); done(ok); };
  show('rescue', `<div class="mid"><div><h2>${o.title}</h2><p style="margin-top:12px">${o.line}</p></div></div><button class="go" id="go">Answer 3 to keep going</button><button class="go b" id="no">${o.no}</button>`);
  on('no', () => end(false)); on('go', () => play({ title: o.title, plan: ['win', 'focus', 'focus'], skip: () => end(true), done: () => { chime([523, 659, 784]); end(true); } }));
}
const TOP = 5, level = id => (load().ups[game] || {})[id] || 0;
function learn() {
  const list = opt.upgrades; if (!list) return math();
  show('learn', `<header><h2>Learn and upgrade</h2><button class="x" id="x" aria-label="Close">${X}</button></header><p class="dim">Answer 3 questions to earn a level. Upgrades are yours to keep.</p>
  <div class="list">${list.map(u => { const n = level(u.id); return `<button class="g up" data-u="${u.id}"${n >= TOP ? ' disabled' : ''}><div style="flex:1;text-align:left"><b>${u.name}</b><span>${u.line}</span><div class="pips" style="margin-top:8px" aria-label="Level ${n} of ${TOP}">${Array.from({ length: TOP }, (_, i) => `<i class="${i < n ? 'd' : ''}"></i>`).join('')}</div></div><strong class="star">${n >= TOP ? 'Full' : 'Earn'}</strong></button>`; }).join('')}</div>
  <button class="go" id="math">Math bonus: 5 questions</button>${opt.bonus ? `<p class="dim" style="text-align:center">Earns ${opt.bonus}</p>` : ''}`);
  on('x', close); on('math', math);
  pane.querySelectorAll('[data-u]').forEach(b => b.onclick = () => { const u = list.find(q => q.id === b.dataset.u); play({ title: u.name, plan: ['focus', 'focus', 'mix'], done(first, ups) {
    const s = load(), n = Math.min(TOP, level(u.id) + 1); save({ ups: { ...s.ups, [game]: { ...s.ups[game], [u.id]: n } } }); try { opt.upgraded?.(); } catch { } chime([523, 659, 784, 1047]);
    show('done', `<div class="mid"><div><h2>${u.name}, level ${n}</h2><p style="margin-top:12px">${u.line}</p>${ups.length ? `<p style="margin-top:12px;font-weight:700;color:#ffc83d">Now you know: ${ups.join(', ')}</p>` : ''}</div></div><button class="go" id="x">Keep playing</button><button class="go b" id="again">Earn another</button>`);
    on('x', close); on('again', learn);
  } }); });
}

/* ---------- screen breaks ---------- */
const due = () => { const s = load(); return s.every > 0 && s.play >= s.every * 60; };
function check() {
  if (open || opt.classic || document.hidden) return;
  const s = load();
  if (s.until) return Date.now() < s.until ? resting() : welcome();
  if (due() && opt.safe?.() !== false) breakTime(true);
}
const skipLink = '<button class="tiny" id="skip">Grown-up skip</button>';
function breakTime(forced) {
  forced = forced === true; const s = load(), m = Math.round(s.play / 60);
  show('break', `<div class="mid"><div><h2>Break time</h2><p style="margin-top:12px">${m >= 5 ? `You've played for ${m} minutes. ` : ''}Your eyes and legs need a rest. Take ${s.len === 1 ? 'one minute' : s.len + ' minutes'} away from the screen${opt.bonus ? ` and earn ${opt.bonus}` : ''}.</p></div></div>
  <button class="go" id="go">Start my break</button>${forced ? skipLink : '<button class="go b" id="x">Not now</button>'}`);
  on('go', () => { chime([523, 659]); save({ began: Date.now(), until: Date.now() + s.len * 60000 }); resting(); });
  on('x', close); on('skip', () => gate(() => { save({ play: 0, until: 0 }); close(); }, () => breakTime(true)));
}
function resting() {
  const s = load(), total = (s.until - s.began) / 1000 || s.len * 60, moves = mix(MOVES), step = 20, C = 2 * Math.PI * 84; let shown = '';
  show('rest', `<div class="mid"><div class="ring"><svg viewBox="0 0 190 190"><circle cx="95" cy="95" r="84" stroke="#fff8e722"/><circle id="arc" cx="95" cy="95" r="84" stroke="#ffc83d" stroke-linecap="round" stroke-dasharray="${C}"/></svg><b id="num" role="timer"></b></div><div><p class="act" id="act" aria-live="polite"></p><p class="dim">You'll hear a chime when it's time to come back.</p></div></div>${skipLink}`);
  on('skip', () => gate(() => { save({ play: 0, until: 0 }); close(); }, resting));
  const tick = () => {
    const left = Math.ceil((load().until - Date.now()) / 1000); if (left <= 0) return welcome();
    root.getElementById('num').textContent = left >= 60 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : left;
    root.getElementById('arc').style.strokeDashoffset = C * (1 - left / total);
    const a = left <= 20 ? 'Look out a window or across the room' : moves[Math.floor((total - left) / step) % moves.length]; // the last 20 seconds are for eyes
    if (a !== shown) { shown = a; root.getElementById('act').textContent = a; if (!opt.muted?.()) speak(a); }
  };
  tick(); if (open === 'rest') timer = setInterval(tick, 250);
}
function welcome() {
  const s = load(); save({ play: 0, until: 0, stars: s.stars + 1 }); const now = pay(); chime([784, 988, 1175]); if (navigator.vibrate) try { navigator.vibrate(200); } catch { }
  show('back', `<div class="mid"><div><h2>Welcome back</h2><p style="margin-top:12px">Good break. ${bonusLine(now)}</p></div></div><button class="go" id="math">Try a math bonus too</button><button class="go b" id="x">Keep playing</button>`);
  on('math', math); on('x', close);
}

/* ---------- grown-ups ---------- */
function gate(yes, no) {
  const a = rnd(13, 19), b = rnd(6, 9);
  show('gate', `<header><h2>Ask a grown-up</h2><button class="x" id="x" aria-label="Go back">${X}</button></header><form class="mid" id="f"><div><p>What is ${a} × ${b}?</p><p style="margin:14px 0"><input id="n" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" aria-label="Answer"></p><p class="dim" id="note" aria-live="polite" style="min-height:22px"></p><button class="go">Continue</button></div></form>`);
  on('x', no); const f = root.getElementById('f'); f.onsubmit = e => { e.preventDefault(); const n = root.getElementById('n'); if (+n.value === a * b) yes(); else { n.value = ''; root.getElementById('note').textContent = 'That\'s not it. Try again.'; } };
}
function adults() {
  const s = load(), state = (k, L) => { const m = got(s, k), l = m.log[L] || [], pct = l.length ? ` (${l.reduce((a, b) => a + b, 0)} of ${l.length})` : ''; return knows(s, k, L) ? 'Knows it' : l.length ? (L < m.at ? 'Needs review' : 'Learning') + pct : L < m.at ? 'Passed' : L === m.at && Object.keys(s.math).length ? 'Up next' : 'Not started'; };
  const row = (n, t) => `<tr><td>${n}</td><td style="${t === 'Knows it' ? 'color:#7fe0ae;font-weight:700' : t.startsWith('Learning') || t.startsWith('Needs') ? 'color:#ffc83d;font-weight:700' : 'color:#c3d3da'}">${t}</td></tr>`;
  const path = k => `<h2 style="font-size:20px;margin-top:8px">${SKILLS[k][0]}</h2><table>${SKILLS[k][1].map((n, L) => row(n, state(k, L))).join('')}</table>`;
  const rest = Object.keys(SKILLS).filter(k => typeof SKILLS[k][1] === 'number').map(k => { const at = got(s, k).at; return row(SKILLS[k][0] + (stepsOf(k) > 1 ? `, level ${at + 1} of ${stepsOf(k)}` : ''), state(k, at)); }).join('');
  const sel = (id, v, o) => `<select id="${id}">${o.map(([n, t]) => `<option value="${n}"${n === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  show('adults', `<header><h2>For grown-ups</h2><button class="x" id="x" aria-label="Close">${X}</button></header>
  <label class="set">Break after ${sel('every', s.every, [[10, '10 minutes'], [15, '15 minutes'], [20, '20 minutes'], [30, '30 minutes'], [0, 'Never']])}</label>
  <label class="set">Break lasts ${sel('len', s.len, [[1, '1 minute'], [2, '2 minutes'], [5, '5 minutes'], [10, '10 minutes']])}</label>
  <label class="set">Questions in games ${sel('ask', s.ask, [[2, 'More'], [1, 'Normal'], [.5, 'Fewer'], [0, 'None']])}</label>
  <label class="set">Work on ${sel('focus', s.focus, [...Object.entries(SKILLS).map(([k, v]) => [k, v[0]]), ['auto', 'Whatever needs it']])}</label>
  <p class="dim">Play time adds up across every game opened from the same icon or browser. Five minutes away counts as a break.</p>
  ${path('sub')}${path('add')}<h2 style="font-size:20px;margin-top:8px">Other skills</h2><table>${rest}</table>
  <p class="dim">A step counts as known after 4 right in a row, or 5 of the last 6, on the first try. Progress is for one player and stays on this device.</p>
  <button class="tiny" id="wipe">Clear math progress</button>
  <button class="go b" id="back">Back to games</button>`);
  for (const id of ['every', 'len', 'ask', 'focus']) root.getElementById(id).onchange = e => save({ [id]: id === 'focus' ? e.target.value : +e.target.value });
  let sure = 0; root.getElementById('wipe').onclick = e => { if (sure++) { save({ math: {}, taught: {} }); adults(); } else e.target.textContent = 'Tap again to clear it all'; };
  on('x', close); on('back', games);
}

/* ---------- play clock ---------- */
let touched = 0, last = 0;
for (const t of ['pointerdown', 'pointermove', 'touchmove', 'keydown']) addEventListener(t, () => { touched = Date.now(); }, { capture: true, passive: true });
function beat() {
  const n = Date.now(), dt = Math.min(2, (n - last) / 1000); last = n; if (document.hidden) return;
  const s = load();
  if (!s.until && s.seen && n - s.seen > 300000) save({ play: 0, seen: n });            // away long enough: that was a break
  else if (!open && n - touched < 60000) save({ play: s.play + dt, seen: n });
  check();
}
function init(o) {
  if (game) return; opt = o; game = o.id; build(); last = touched = Date.now();
  if (o.button) { const b = document.createElement('button'); b.id = 'fab'; b.textContent = 'Games'; b.onclick = e => { e.stopPropagation(); games(); }; for (const t of ['pointerdown', 'touchstart', 'mousedown']) b.addEventListener(t, e => e.stopPropagation(), { passive: true }); root.append(b); }
  setInterval(beat, 1000);
}
window.Arcade = { VERSION, init, games, math, learn, moment, power, rescue, level, break: breakTime, claim, check, get open() { return !!open; }, _: { SKILLS, load, save, slot, mark, known, stepsOf, showSub, showAdd, subStep, SUB, setGame: g => { game = g; } } };
})();
