// The Inbox as an 8-bit letter tray: empty, a letter lying in it, or a new one dropping in. The drawings are plain files
// in assets/, so CSS, a page or a README can use them too. Drawn on 24 × 24 pixels, like CoinStack.
import empty from '../assets/inbox-empty.svg';
import fresh from '../assets/inbox-new.svg';
import waiting from '../assets/inbox-waiting.svg';

const PICTURES = { empty, waiting, new: fresh };
export type InboxState = keyof typeof PICTURES;

export const InboxIcon = ({ state, size = 32 }: { state: InboxState; size?: number }) => (
  <img src={PICTURES[state]} alt="" width={size} height={size} className="shrink-0" />
);
