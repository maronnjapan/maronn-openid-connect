/**
 * 対応の台帳の記録を画面に出すときの、記録の種類の見分け方と、日本語の言葉。
 * 欄の値は英語で書き（content.config.ts）、読む人には日本語で見せる。
 */
import type { CollectionEntry } from 'astro:content';

/** 記録の種類。対応の記録（<対応>）か、ケースの記録（<対応>/<ケース>）か。 */
export type LedgerKind = 'work' | 'case';

type LedgerData = Pick<CollectionEntry<'docs'>['data'], 'status' | 'assessment' | 'agreed'>;
type Agreement = NonNullable<LedgerData['agreed']>;

const STATUS = {
  work: { proposed: '計画中', discussing: '要相談', agreed: '計画に合意済み', implemented: '実装済み' },
  case: { proposed: '提案中', discussing: '要相談', agreed: '合意済み', implemented: '実装済み' },
} as const;
const HOW = { individual: '個別に', bulk: 'まとめて' } as const;
const WHERE = { chat: '会話', board: '合意ボード' } as const;

/** Claude の見立ての言葉。 */
export const ASSESSMENT = { 'spec-defined': '仕様どおり', 'needs-choice': '選ぶ必要がある' } as const;

/**
 * ページの id から記録の種類を返す。対応の記録の形（<対応>）でもケースの記録の形（<対応>/<ケース>）でもなければ undefined。
 * 台帳の読み方のような記録でないページも同じ形の id を持つので、記録かどうかは、呼ぶ側が status の有無で見分ける。
 */
export function ledgerKind(id: string): LedgerKind | undefined {
  const segments = id.split('/');
  if (segments.some((segment) => segment === '')) return undefined;
  if (segments.length === 1) return 'work';
  return segments.length === 2 ? 'case' : undefined;
}

/** ケースの id から、そのケースが属する対応の id を返す。 */
export function workIdOf(id: string): string {
  return id.split('/')[0];
}

/** 日付を YYYY-MM-DD で返す。 */
export function dateText(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** 状態の言葉。対応とケースで、実装の前の呼び方が違う。 */
export function statusText(status: NonNullable<LedgerData['status']>, kind: LedgerKind): string {
  return STATUS[kind][status];
}

/** 合意か確認かと、その時期。選ぶ必要があったケースは実装の後でも合意、ほかは実装の後の確認である。 */
function timingText(agreed: Agreement, assessment: LedgerData['assessment']): string {
  if (agreed.timing === 'before') return '実装の前に合意';
  return assessment === 'needs-choice' ? '実装の後に合意' : '実装の後に確認';
}

/** 合意や確認の時期と、そのしかた（個別にかまとめてか、日付、場所）。 */
export function agreementText(agreed: Agreement, assessment: LedgerData['assessment']): string {
  return `${timingText(agreed, assessment)}（${HOW[agreed.how]}・${dateText(agreed.on)}・${WHERE[agreed.where]}）`;
}

/** 一覧に出す、記録の状態と、人の合意や確認の一言。 */
export function stateText({ status, assessment, agreed }: LedgerData, kind: LedgerKind): string {
  if (!status) return '';
  const label = statusText(status, kind);
  if (status === 'implemented') {
    return agreed ? `${label}・${timingText(agreed, assessment)}（${dateText(agreed.on)}）` : `${label}・人の確認：まだ`;
  }
  if (status === 'agreed') return agreed ? `${label}（${dateText(agreed.on)}）・実装はまだ` : label;
  if (status === 'proposed' && assessment === 'needs-choice') return `${label}・人の合意を待つ`;
  return label;
}

/** 人の合意を待つ記録か。選ぶ必要があって提案中のケースと、気になる点が返された記録。 */
export function waitsForAgreement({ status, assessment }: LedgerData): boolean {
  return status === 'discussing' || (status === 'proposed' && assessment === 'needs-choice');
}

/** 人の確認を待つ記録か。合意を待たずに実装し、まだ誰も確認していない記録。 */
export function waitsForConfirmation({ status, agreed }: LedgerData): boolean {
  return status === 'implemented' && !agreed;
}
