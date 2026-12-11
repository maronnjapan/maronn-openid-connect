/**
 * 対応の台帳の記録を画面に出すときの、記録の種類の見分け方と、日本語の言葉。
 * 欄の値は英語で書き（content.config.ts）、読む人には日本語で見せる。
 */
import type { CollectionEntry } from 'astro:content';
import { treeOf } from '../../tree.mjs';

/** 記録の種類。対応（<対応>）、実装方針（<対応>/<方針>）、ケース（<対応>/<方針>/<ケース>）のどれか。 */
export type LedgerKind = 'work' | 'plan' | 'case';

type LedgerData = Pick<CollectionEntry<'docs'>['data'], 'status' | 'assessment' | 'agreed'>;
type Agreement = NonNullable<LedgerData['agreed']>;
/** 記録が人の何を待っているか。合意、確認、実装のどれか。 */
export type Waiting = 'agreement' | 'confirmation' | 'building';
/** 記録の進み具合の一段。済んだ（done）、いまここ（now）、これから（todo）のどれか。 */
export type Step = { label: string; state: 'done' | 'now' | 'todo' };

const PLANNED = { proposed: '計画中', discussing: '要相談', agreed: '計画に合意済み', implemented: '実装済み' } as const;
const STATUS = {
  work: PLANNED,
  plan: PLANNED,
  case: { proposed: '提案中', discussing: '要相談', agreed: '合意済み', implemented: '実装済み' },
} as const;
const HOW = { individual: '個別に', bulk: 'まとめて' } as const;
const WHERE = { chat: '会話', board: '合意ボード' } as const;

/** 記録の種類の言葉。 */
export const KIND = { work: '対応', plan: '実装方針', case: 'ケース' } as const;

/** Claude の見立ての言葉。 */
export const ASSESSMENT = { 'spec-defined': '仕様どおり', 'needs-choice': '選ぶ必要がある' } as const;

/**
 * ページの id から記録の種類を返す。記録の形の id でなければ undefined。
 * 台帳の読み方のような記録でないページも同じ形の id を持つので、記録かどうかは、呼ぶ側が status の有無で見分ける。
 */
export function ledgerKind(id: string): LedgerKind | undefined {
  const segments = id.split('/');
  if (segments.some((segment) => segment === '')) return undefined;
  return ([undefined, 'work', 'plan', 'case'] as const)[segments.length];
}

/** 記録の id から、その記録が属する対応の id を返す。 */
export function workIdOf(id: string): string {
  return id.split('/')[0];
}

/** ケースの id から、そのケースが属する実装方針の id を返す。 */
export function planIdOf(id: string): string {
  return id.split('/').slice(0, 2).join('/');
}

/** 日付を YYYY-MM-DD で返す。 */
export function dateText(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * 台帳の木を、サイトのページの集まりから作る。対応は実装方針を、実装方針はケースを、読む順に持つ（tree.mjs の treeOf）。
 * ページを作るときは、台帳のディレクトリではなくページの集まりから読む。ビルドした後のコードは、ディレクトリの場所を知らないからである。
 */
export function ledgerTreeOf(entries: CollectionEntry<'docs'>[]) {
  return treeOf(
    entries
      .filter(({ id, data }) => ledgerKind(id) !== undefined && data.status !== undefined)
      .map(({ id, data, body }) => ({
        id,
        title: data.title,
        description: data.description,
        status: data.status,
        assessment: data.assessment,
        agreed: data.agreed !== undefined,
        started: data.started ? dateText(data.started) : undefined,
        focus: data.focus ?? [],
        body: body ?? '',
      })),
  );
}

/** 状態の言葉。対応・実装方針とケースで、実装の前の呼び方が違う。 */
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

/** 記録が人の何を待っているか。何も待っていなければ undefined。 */
export function waitingOf(data: LedgerData): Waiting | undefined {
  if (waitsForAgreement(data)) return 'agreement';
  if (waitsForConfirmation(data)) return 'confirmation';
  return data.status === 'proposed' || data.status === 'agreed' ? 'building' : undefined;
}

/**
 * 記録の進み具合を、段の並びで返す。選ぶ必要があるケースは、提案、人の合意、実装の順に進む。
 * ほかの記録（対応、実装方針、仕様どおりのケース）は、計画、実装、人の確認の順に進む。
 */
export function stepsOf(data: LedgerData, kind: LedgerKind): Step[] {
  const { status, assessment, agreed } = data;
  const choice = kind === 'case' && assessment === 'needs-choice';
  // 台帳より前から実装していた振る舞いは、実装の後に合意する。
  const builtFirst = choice && agreed?.timing === 'after';
  const labels = choice
    ? builtFirst
      ? ['提案', '実装', '人の合意']
      : ['提案', '人の合意', '実装']
    : [kind === 'case' ? '提案' : '計画', '実装', '人の確認'];
  const done = (count: number): Step[] =>
    labels.map((label, index) => ({ label, state: index < count ? 'done' : index === count ? 'now' : 'todo' }));
  if (status === 'implemented') return done(choice || agreed ? 3 : 2);
  if (status === 'agreed') return done(choice ? 2 : 1);
  if (status === 'discussing') return done(choice ? 1 : 2).map((step) => (step.state === 'now' ? { ...step, label: `${step.label}（要相談）` } : step));
  return done(1);
}

/** いま、この記録について人に求めていること。読む人が、何をすればよいかを一文で知るための言葉である。 */
export function nextText(data: LedgerData, kind: LedgerKind): string {
  if (data.status === 'discussing') return '気になる点が返されています。答えが片付くまで、この記録は要相談のままです。';
  const waiting = waitingOf(data);
  if (waiting === 'agreement') return '案を選んでもらうのを待っています。合意するまで、このケースは実装しません。';
  if (waiting === 'confirmation') return '実装は済んでいます。読んで「確認した」と伝えるか、気になる点を返してください。';
  if (waiting === 'building') return data.status === 'agreed' ? '合意は済んでいて、実装を待っています。' : `この${KIND[kind]}は、まだ実装していません。`;
  return '合意または確認が済んでいます。経緯を辿るための記録です。';
}
