// The rules of ISKBets Coin (ISKB). They are fixed in genesis.json and can't change unless everyone moves to a new chain.

export const CHAIN_ID = 4752387; // ISKBETS on a phone keypad
export const GENESIS_HASH = '0xb6bc50536ce2f1d4596060421fe8f9ba6f4fde228f470c2f5f35757e845abc36';
export const PROJEKT = { adress: '0x1A58b66b0cBF19D76Cd0Ee2d4FaB41EF760f106D', antal: 50_000_000 };
export const GRUNDARE = { adress: '0xfD6E72079750cdC0DF60C24b5b6Df885B364AB9F', antal: 20_000_000 };

// Mining: 30 million. 29 million follow the schedule, and 1 million is set aside for the extra rewards
// given when two computers find a block at the same time (see extra below).
// The reward drops 16% per "year" (2.4 million blocks of about 13 seconds).
const MINED_TOTAL = 29_000_000, DROP = 0.16, YEARS = 60;
export const BLOCKS_PER_YEAR = 2_400_000;
const round = n => Math.floor(n * 1e6) / 1e6;
export const REWARDS = [
  ...Array.from({ length: YEARS }, (_, y) => round((MINED_TOTAL * DROP / BLOCKS_PER_YEAR) * (1 - DROP) ** y)),
  0, // after that, no more are created
];
export const rewardAt = block => REWARDS[Math.min(YEARS, Math.floor(block / BLOCKS_PER_YEAR))];

const wei = coins => '0x' + (BigInt(Math.round(coins * 1e6)) * 10n ** 12n).toString(16);
const ZERO = '0x' + '0'.repeat(64);

// Everything created up to a block, without extra rewards.
export function skapat(block) {
  let sum = PROJEKT.antal + GRUNDARE.antal;
  for (let y = 0; y < YEARS && block > 0; y++, block -= BLOCKS_PER_YEAR) sum += REWARDS[y] * Math.min(block, BLOCKS_PER_YEAR);
  return sum;
}
// Extra reward in wei for a side block: part to whoever found it and 1/32 to whoever included it.
export function extra(block, sidoblock) {
  const r = BigInt(wei(rewardAt(block)));
  return r * BigInt(sidoblock + 8 - block) / 8n + r / 32n;
}

export function genesis(timestamp, message) {
  const rules = ['eip2FBlock', 'eip7FBlock', 'eip150Block', 'eip155Block', 'eip160Block', 'eip161FBlock', 'eip170FBlock',
    'eip100FBlock', 'eip140FBlock', 'eip198FBlock', 'eip211FBlock', 'eip212FBlock', 'eip213FBlock', 'eip214FBlock', 'eip658FBlock',
    'eip145FBlock', 'eip1014FBlock', 'eip1052FBlock', 'eip152FBlock', 'eip1108FBlock', 'eip1344FBlock', 'eip1884FBlock', 'eip2028FBlock',
    'eip2200FBlock', 'eip2565FBlock', 'eip2718FBlock', 'eip2929FBlock', 'eip2930FBlock', 'eip3541FBlock', 'eip3529FBlock',
    'eip3651FBlock', 'eip3855FBlock', 'eip3860FBlock', 'disposalBlock'];
  return {
    config: {
      networkId: CHAIN_ID, chainId: CHAIN_ID, ...Object.fromEntries(rules.map(r => [r, 0])), ethash: {},
      blockReward: Object.fromEntries(REWARDS.map((r, y) => [String(y * BLOCKS_PER_YEAR), wei(r)])), requireBlockHashes: {},
    },
    nonce: '0x0', timestamp: '0x' + timestamp.toString(16), extraData: '0x' + Buffer.from(message).subarray(0, 32).toString('hex'),
    gasLimit: '0x1c9c380', difficulty: '0x' + START_DIFFICULTY.toString(16), mixHash: ZERO, coinbase: '0x' + '0'.repeat(40),
    alloc: Object.fromEntries([PROJEKT, GRUNDARE].map(x => [x.adress.toLowerCase(), { balance: wei(x.antal) }])),
    number: '0x0', gasUsed: '0x0', parentHash: ZERO,
  };
}

// About right for one processor core. After that the difficulty adjusts itself at every block.
const START_DIFFICULTY = 1_000_000;
