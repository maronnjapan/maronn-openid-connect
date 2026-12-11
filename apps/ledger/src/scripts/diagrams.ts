/**
 * 台帳のページの図を描く。ledger-markdown.mjs が Mermaid のソースを入れた <pre class="ledger-diagram"> を、
 * ブラウザで SVG に描き直す。図の無いページでは Mermaid を読み込まない。
 * 明るい主題と暗い主題を切り替えたら、その主題で描き直す。
 */
const SELECTOR = 'pre.ledger-diagram';
let drawn = 0;

/** いまの主題に合う Mermaid の主題。Starlight は主題を <html data-theme> に持つ。 */
function themeOf(): 'dark' | 'default' {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'default';
}

/** ページの図をすべて、いまの主題で描く。描けなかった図は、ソースのまま残す。 */
async function drawDiagrams(): Promise<void> {
  const targets = [...document.querySelectorAll<HTMLElement>(SELECTOR)];
  if (targets.length === 0) return;
  const { default: mermaid } = await import('mermaid');
  mermaid.initialize({
    startOnLoad: false,
    theme: themeOf(),
    securityLevel: 'strict',
    // 箱の大きさは字の幅から決まるので、測るときと描くときで同じ書体になるように、ページの書体を名指しする。
    fontFamily: getComputedStyle(document.body).fontFamily,
    // 日本語の説明が細かく折り返されないように、箱の中の一行を長めにする。
    flowchart: { wrappingWidth: 360 },
  });
  for (const target of targets) {
    // ソースは属性から読む。描いた後は要素の中身が SVG に替わるので、描き直すときも属性が要る。
    const source = target.dataset.source ?? target.textContent ?? '';
    try {
      drawn += 1;
      const { svg } = await mermaid.render(`ledger-diagram-${drawn}`, source);
      target.innerHTML = svg;
      target.dataset.drawn = 'true';
    } catch (error) {
      target.textContent = source;
      target.dataset.drawn = 'failed';
      console.error('The diagram could not be drawn.', error);
    }
  }
}

void drawDiagrams();
new MutationObserver(() => void drawDiagrams()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
