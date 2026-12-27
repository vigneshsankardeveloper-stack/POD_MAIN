// How a piece is made, as three numbered cards.
import Icon from "./Icon";

export default function Process() {
  return (
    <ol className="process">
      <li><Icon name="art-palette" size={120} /><p><strong>Create Art</strong>Original designs</p></li>
      <li><Icon name="printer" size={120} /><p><strong>Print with Care</strong>Made after you order</p></li>
      <li><Icon name="delivery-truck" size={120} /><p><strong>Deliver Happiness</strong>Tracked to your door</p></li>
    </ol>
  );
}
