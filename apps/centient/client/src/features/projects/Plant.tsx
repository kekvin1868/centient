// A project drawn as an 8-bit plant in a pot, on a tile of the project's own colour (`proj-*` in styles.css): a coin
// in the soil when a round starts, a sprout, a bush, and a coin in bloom when the payout is due. A closed project is
// an empty pot. Only a picture: the days left are always in words next to it. Also the coin stacks beside what all
// projects pay in a month (CoinStacks), drawn the same way.
import type { Project } from '../../models/project';

const POT = [
  '..kssssssssssk..',
  '..kppppppppqqk..',
  '..kkkkkkkkkkkk..',
  '...kpppppppqk...',
  '...kppppppqqk...',
  '....kkkkkkkk....',
];
// Ten rows of 16 above the pot. k line, g leaf, l its light, y coin, o its shade, w its shine, s soil, p pot, q its shade.
const GROWN = {
  empty: [],
  seed: ['......kkkk......', '.....kywyok.....', '.....kwyyok.....', '.....kyyook.....'],
  sprout: [
    '...kk......kk...',
    '..klgk....kglk..',
    '..kggkk..kkggk..',
    '...kkggkkggkk...',
    '......kggk......',
  ],
  bush: [
    '......kkkk......',
    '.....klgggk.....',
    '.....kggggk.....',
    '..kkk.kggk.kkk..',
    '.klggkkggkkgglk.',
    '.kggggkggkggggk.',
    '..kkggggggggkk..',
    '....kkkggkkk....',
    '......kggk......',
    '......kggk......',
  ],
  bloom: [
    '.....kkkkkk.....',
    '....kyyyyyok....',
    '....kywwyyok....',
    '....kywyyyok....',
    '....kyyyyook....',
    '.kkk.kkkkkk.kkk.',
    '.klgkkkggkkkglk.',
    '.kggggggggggggk.',
    '..kkkkkggkkkkk..',
    '......kggk......',
  ],
};
export type Stage = keyof typeof GROWN;

// One path per colour, one rectangle per run of the same pixel.
function draw(rows: string[]) {
  const paths: Record<string, string> = {};
  rows.forEach((row, i) => {
    for (const m of row.matchAll(/([a-z])\1*/g))
      paths[m[1]] =
        `${paths[m[1]] ?? ''}M${m.index} ${16 - rows.length + i}h${m[0].length}v1h-${m[0].length}z`;
  });
  return Object.entries(paths);
}
const DRAWN = Object.fromEntries(
  Object.entries(GROWN).map(([stage, plant]) => [stage, draw([...plant, ...POT])]),
) as Record<Stage, [string, string][]>;

// Three stacks of coins, each taller than the one before.
const STACKS = draw([
  '..........kkkkkk',
  '..........kwyyok',
  '..........kyyook',
  '..........kkkkkk',
  '..........kwyyok',
  '..........kyyook',
  '.....kkkkkkkkkkk',
  '.....kwyyokwyyok',
  '.....kyyookyyook',
  '.....kkkkkkkkkkk',
  '.....kwyyokwyyok',
  '.....kyyookyyook',
  'kkkkkkkkkkkkkkkk',
  'kwyyokwyyokwyyok',
  'kyyookyyookyyook',
  'kkkkkkkkkkkkkkkk',
]);

function Art({ paths, size }: { paths: [string, string][]; size: number }) {
  return (
    <svg
      aria-hidden="true"
      className="shrink-0"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
    >
      {paths.map(([c, d]) => (
        <path key={c} d={d} fill={`var(--px-${c})`} />
      ))}
    </svg>
  );
}

export const CoinStacks = () => <Art paths={STACKS} size={32} />;

/** How far its round is: a third at a time, in bloom from the due day on. */
export function stageOf({ current: r, roundDays }: Pick<Project, 'current' | 'roundDays'>): Stage {
  if (!r) return 'empty';
  if (r.lateDays > 0 || r.day >= roundDays) return 'bloom';
  const done = r.day / roundDays;
  return done < 1 / 3 ? 'seed' : done < 2 / 3 ? 'sprout' : 'bush';
}

export function Plant({ stage, size = 48 }: { stage: Stage; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-sm border border-on-violet bg-[var(--proj)]"
      style={{ width: size + 8, height: size + 8 }}
    >
      <Art paths={DRAWN[stage]} size={size} />
    </span>
  );
}
