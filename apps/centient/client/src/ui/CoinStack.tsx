// Three stacks of gold coins, 8-bit: money that comes in. The drawing is assets/coin-stack.svg, a plain file, so CSS,
// a page or a README can use it too. Drawn on 24 × 24 pixels: 24, 48 or 72 keeps every pixel the same size.
import coins from '../assets/coin-stack.svg';

export const CoinStack = ({ size = 48 }: { size?: number }) => (
  <img src={coins} alt="" width={size} height={size} className="shrink-0" />
);
