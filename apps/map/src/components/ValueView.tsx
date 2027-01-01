import type { NodeValue, ValueSummary } from '@maronn-openid-connect/map-analysis/traced';
import { thrownText, valueRows, valueText, VALUE_WORDS } from '../lib/values';

/** The members of a value, a row each: a member that has members of its own opens in place, level by level. */
function ValueMembers({ value }: { value: ValueSummary }) {
  const { rows, more } = valueRows(value);
  return (
    <ul className="value-rows">
      {rows.map((row) => (
        <li key={row.name}>
          {row.inside === undefined ? (
            <>
              <span className="value-name mono">{row.name}</span> <code className="mono">{row.text}</code>
            </>
          ) : (
            <details>
              <summary>
                <span className="value-name mono">{row.name}</span> <code className="mono">{row.text}</code>
              </summary>
              <ValueMembers value={row.inside} />
            </details>
          )}
        </li>
      ))}
      {more > 0 ? <li className="note">ほか {more} 個（地図の OP は、大きな値の先頭だけを記録します）</li> : null}
    </ul>
  );
}

/**
 * What a statement came to for the request followed, under its line in the
 * scene: what it is (結果, 返した値, 投げたエラー) and the value on one line;
 * a value with members opens to list them (lib/values.ts valueRows).
 */
export function ValueView({ came }: { came: NodeValue }) {
  const head = (
    <>
      <span className="flow-label">{VALUE_WORDS[came.kind]}</span> <code className="mono">{came.kind === 'thrown' ? thrownText(came.value, 140) : valueText(came.value, 140)}</code>
    </>
  );
  if (valueRows(came.value).rows.length === 0) return <p className={`line-value value-${came.kind}`}>{head}</p>;
  return (
    <details className={`line-value value-${came.kind}`}>
      <summary title="押すと、値の中身を読めます">{head}</summary>
      <ValueMembers value={came.value} />
    </details>
  );
}
