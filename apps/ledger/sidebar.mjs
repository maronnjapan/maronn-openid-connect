/**
 * 対応の台帳のサイドバーを、台帳の木（tree.mjs）から作る。
 *
 * 対応ごとに組を作り、始めた日の新しい対応を上に並べる。組の中は読む順で、対応の全体のページ、
 * 実装方針、その方針のケースの順に並ぶ。ケースは、属する実装方針のすぐ下に、字下げして並べる
 * （src/styles/ledger.css）。ページの下の「前へ」「次へ」もこの順になり、行の名前がそのまま出るので、
 * 上から読めば、全体から細部へ進み、次がどの方針かケースかが分かる。
 *
 * 人の手を待っている記録には札を付ける（合意待ち、確認待ち、要相談、実装前）。
 *
 * 対応やケースを足すたびに astro.config.mjs を書き換えなくて済むように、ここでディレクトリを読む。
 * 読むのは astro が設定を読み込むときなので、dev サーバーを動かしたまま記録を足したときは、
 * dev サーバーを起動し直すとサイドバーに出る。
 */
import { LEDGER_DIRECTORY, ledgerTree, waitingOf } from './tree.mjs';

const BADGES = {
  discussing: { text: '要相談', variant: 'danger' },
  agreement: { text: '合意待ち', variant: 'caution' },
  confirmation: { text: '確認待ち', variant: 'note' },
  building: { text: '実装前', variant: 'default' },
};

/** 記録が人の手を待っているときの札。待っていなければ undefined。 */
export function badgeOf(record, kind) {
  if (record.status === 'discussing') return BADGES.discussing;
  return BADGES[waitingOf(record, kind)];
}

/** サイドバーの一行。待っている記録には札が付く。ケースの行には、字下げのための class を付ける。 */
function item(label, record, kind) {
  const badge = badgeOf(record, kind);
  return {
    label,
    slug: record.id,
    ...(badge ? { badge } : {}),
    ...(kind === 'case' ? { attrs: { class: 'ledger-sidebar-case' } } : {}),
  };
}

/** サイドバーの「対応」に並べる組。対応ごとに一つで、対応の全体、実装方針、そのケースの順に並ぶ。 */
export function ledgerSidebar(directory = LEDGER_DIRECTORY) {
  return ledgerTree(directory).map((work) => ({
    label: work.title,
    collapsed: true,
    items: [
      item('対応の全体', work, 'work'),
      ...work.plans.flatMap((plan, index) => [
        item(`方針 ${index + 1}：${plan.title}`, plan, 'plan'),
        ...plan.cases.map((record) => item(`ケース：${record.title}`, record, 'case')),
      ]),
    ],
  }));
}
