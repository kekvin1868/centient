// Words for the first run. Markup: {pink|word} {cyan|word} {shake|word} (see ui/night/RichType).

/** One line per account type for the type picker. */
export const KIND_NOTES: Record<string, string> = {
  BANK: 'Salary lands here, big bills leave.',
  DEBIT_CARD: 'A card that spends straight from your money.',
  EWALLET: 'Rides, snacks, top-ups.',
  CASH: 'Notes and coins in a drawer.',
  CREDIT_CARD: 'Spend now, the bill comes later.',
  PAYLATER: 'Buy now, pay in parts.',
  EXCHANGE: 'Coins on an exchange.',
};

/** Shown once each, after 8 quiet seconds in that place. */
export const HINTS = {
  menu: 'Tap a row to pick it, tap again to rename. Tap a balance or a pocket to set it. {cyan|?} up top has the full guide.',
  pocket:
    'Rough is fine. Type it, pick where the money comes from, hit {pink|SET}. Not sure? {cyan|LEAVE ???}.',
  delete: '{cyan|BACK TO BALANCE} keeps the account total. {pink|REMOVE MONEY} drops it.',
  type: 'Pick a type. Tap outside to keep the old one.',
  card: 'Type the limit, set the two days with {cyan|◂ ▸}. Both are on your statement. Then {pink|SET}.',
  confirm: "Look it over. {pink|CONFIRM} if it's right, tap outside to keep editing.",
  board: 'Drag the board to look around, pinch to zoom. {cyan|LINK} draws arrows pocket to pocket.',
};

/** What a project is, for someone who has none yet. */
export const PROJECT_NOTE =
  "Money you already put in someone's project. It pays you a share each round (bagi hasil).";

export const GUIDE: [string, string][] = [
  ['START HERE', 'Nothing saves until you hit {pink|CONFIRM}. You see every change first.'],
  [
    'ACCOUNTS',
    'Where money lives: a bank, an e-wallet, cash. Three are ready. Keep, drop, rename, or add your own (up to 20).',
  ],
  [
    'BALANCE',
    'Money not set aside in a pocket. {cyan|FROM POCKET} or {cyan|OTHER ACCOUNT} fills it from money you already typed in.',
  ],
  [
    'POCKETS',
    'Money set aside for savings or bills. {cyan|FROM BALANCE} and {cyan|FROM POCKET} move money, so the total stays. {pink|NEW MONEY} adds to the total. Lower a pocket and the rest goes back to the balance.',
  ],
  [
    'PROJECTS',
    "Money you already put in someone's project, paying you a share each round. Set its % and round, and which account it {cyan|PAYS INTO}. Add new money later, from the Projects tab.",
  ],
  [
    '{pink|???}',
    "A balance you haven't set. That's fine. It starts at Rp0 and you can set it later.",
  ],
  [
    'TYPES',
    'Hold a row or tap {cyan|TYPE} to pick one. A card or pay later needs its {pink|LIMIT + BILL DAYS}, both on your statement. Its balance is what you already used.',
  ],
  [
    'FLOW MAP',
    'The board button, bottom right. Draw arrows between pockets to sketch where money moves.',
  ],
];

export const CONTROLS: [string, [string, string][]][] = [
  [
    'TOUCH',
    [
      ['TAP', 'Pick an account'],
      ['TAP AGAIN', 'Rename it'],
      ['HOLD', 'Pick its type'],
      ['SWIPE ←', 'Drop it (swipe → to keep)'],
      ['TAP OUTSIDE', 'Close any dialog'],
    ],
  ],
  [
    'MENU',
    [
      ['↑ ↓ · J K', 'Move'],
      ['⏎ · R', 'Rename (adds on a + row)'],
      ['N', 'New account'],
      ['T', 'Pick a type'],
      ['D · ⌫', 'Drop, keep or delete'],
      ['P', 'New pocket'],
      ['L', 'Card limit + bill days, project terms'],
      ['0 · 1–9', 'Set the balance · pocket 1–9'],
      ['C', 'Flow board'],
      ['⌘/CTRL Z', 'Undo'],
      ['⌘/CTRL ⏎', 'Confirm'],
      ['ESC', 'Close the top dialog'],
    ],
  ],
  [
    'KEYPAD',
    [
      ['0–9 · ⌫', 'Type the amount'],
      ['K · J', 'Add 000 · 000000'],
      ['+ − × ÷', 'Work out a sum'],
      ['DEL', 'Clear'],
      ['?', 'Leave it ???'],
      ['⏎', 'Set'],
      ['↑ ↓', 'Move Balances: pick where it goes'],
    ],
  ],
  [
    'BOARD',
    [
      ['DRAG BOARD', 'Pan (or SPACE + drag)'],
      ['PINCH · ⌘/CTRL SCROLL', 'Zoom'],
      ['+ − · 0 · F', 'Zoom · 100% · Fit'],
      ['V · L · P · E', 'Move · Link · Pen · Erase'],
      ['⌘/CTRL Z', 'Undo'],
      ['C · ESC', 'Close'],
    ],
  ],
];
