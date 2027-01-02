/**
 * What the map's E2E specs read on the page, as a reader finds it: the
 * flow of an endpoint, its request panel (and the button that shows and
 * hides it) and the response, the line that
 * says how the replay follows the request (sent, opened or previewed), where an edited request parts from the one before the edits, the playback and the flowchart
 * of the frame it shows, the recent requests of the workspace; and the
 * workspace the page uses, for the requests a spec sends outside the page.
 * The specs assert what these give.
 */
import { LIVE_PREFIX, WORKSPACE_COOKIE, WORKSPACE_HEADER, type ExchangeSummary } from '@maronn-openid-connect/live-op/api';
import type { APIRequestContext, BrowserContext, Locator, Page } from '@playwright/test';

export { EXCHANGE_HEADER, WORKSPACE_HEADER } from '@maronn-openid-connect/live-op/api';

/** The name of a flowchart node the request passed: before the scene shown, the scene shown, or where the scene ends (FlowChart.tsx STATE_WORDS). */
export const PASSED = /。(このリクエストが通った|いまの場所|この場面で終わる所)(。|$)/;

/** The name of the flowchart node the playback is at. */
export const HERE = /。いまの場所(。|$)/;

/** The name of the flowchart node of the call the playback is inside: its chart stands beside the chart of this node. */
export const INSIDE = /。いまこの呼び出しの中にいる(。|$)/;

/** The name of a flowchart node the request passes after the scene shown. */
export const AHEAD = /。このリクエストがこの先で通る(。|$)/;

/** The name of a flowchart node the request does not pass. */
export const NOT_TAKEN = /。このリクエストは通らない(。|$)/;

/** A user of the OP's settings (packages/live-op seed.ts). */
export const USER = { username: 'testuser', password: 'password' };

/** The confidential client of the live OP that authenticates with HTTP Basic (seed.ts), and the path of the OP's own callback page, one of its redirect URIs. */
export const CLIENT = { id: 'client-1', callbackPath: `${LIVE_PREFIX}callback` };

/** The PKCE pair of RFC 7636 Appendix B. */
export const PKCE = { verifier: 'dBjftJeZ4CVP-mJ0kjQ1ZR8IdPz5NgHZQsy6W7GA0Q', challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM' };

/** Escape a text for a regular expression. */
function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Open the flow of an endpoint of the Hono OP as a playback (`#hono--<endpoint>;p`), with more options of the hash (`;x=x3`),
 * its request panel shown: a screen narrower than 1600px (the specs' 1440px) hides the panel until the reader shows it.
 */
export async function openFlow(page: Page, endpoint: string, more = ''): Promise<void> {
  await page.goto(`/#hono--${endpoint};p${more}`);
  await showRequestPanel(page);
}

/** The button of the bar above the stage that shows and hides the request panel (aria-expanded says which). */
export function requestPanelToggle(page: Page): Locator {
  return page.getByRole('button', { name: 'リクエスト', exact: true });
}

/** Show the request panel of the flow shown, when it is hidden; a panel shown stays shown. */
export async function showRequestPanel(page: Page): Promise<void> {
  const toggle = requestPanelToggle(page);
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
}

/** The area the chart of the flow is drawn in, where it pans and zooms (not the chart itself, which moves inside it). */
export function chartArea(page: Page): Locator {
  return page.getByRole('group', { name: /^フロー図（/ });
}

/** The select of the cases of the endpoint shown (想定リクエスト). */
export function caseSelect(page: Page): Locator {
  return page.getByRole('combobox', { name: '想定リクエスト' });
}

/** The panel of the request of the flow: the form, the response and the recent requests. */
export function requestPanel(page: Page): Locator {
  return page.getByRole('region', { name: 'リクエスト', exact: true });
}

/** The form of the request to run on the live OP. */
export function requestForm(page: Page): Locator {
  return page.getByRole('form', { name: '実行するリクエスト' });
}

/** The value box of a row of the request form, by the row's name (`password`, `csrf_token`). */
export function formValue(page: Page, name: string): Locator {
  return requestForm(page).getByRole('textbox', { name: `${name}の値`, exact: true });
}

/** The button that sends the request of the form. */
export function runButton(page: Page): Locator {
  return requestForm(page).getByRole('button', { name: '▶ このリクエストを実行' });
}

/** The line of the response the OP gave (`応答 302 Found`). */
export function responseLine(page: Page): Locator {
  return requestPanel(page).getByRole('paragraph').filter({ has: page.getByText('応答', { exact: true }) });
}

/** The line that names the request shown: sent from the page (実行したリクエスト) or opened from the workspace (開いたリクエスト), with its id and how it came; none for a preview. */
export function exchangeLine(page: Page): Locator {
  return requestPanel(page).getByRole('paragraph').filter({ has: page.getByText(/^(実行した|開いた)リクエスト$/) });
}

/** The line that says the playback follows the way the request took, with the ending it reached. */
export function replayLine(page: Page): Locator {
  return requestPanel(page).getByText(/^このリクエストが通った道筋を再生しています/);
}

/** The line that names a preview of the request shown: run on a copy of the workspace's state, nothing sent (送る前の試算). */
export function previewLine(page: Page): Locator {
  return requestPanel(page).getByRole('paragraph').filter({ has: page.getByText('送る前の試算', { exact: true }) });
}

/** The line that says the playback follows the way a preview of the request shown would take, with the ending it reaches. */
export function previewReplayLine(page: Page): Locator {
  return requestPanel(page).getByText(/^このリクエストを送ると通る道筋を再生しています/);
}

/** The line that says where the request shown parts from the request it was edited from (how many places), or that both take the same way. */
export function partingNote(page: Page): Locator {
  return requestPanel(page).getByText(/^書き換える前のリクエストと/);
}

/** The button of a place where the request shown parts from the request it was edited from, by the function it is in (`describeIntrospectedToken()`): it moves the playback to that scene. */
export function partingButton(page: Page, name: string): Locator {
  return requestPanel(page).getByRole('button', { name, exact: true });
}

/** The warning that the way replayed and what the request ran disagree (passes where it ran nothing, or skips a call or a side it took). */
export function mismatchWarning(page: Page): Locator {
  return page.getByRole('alert').filter({ hasText: '再生する道筋と、このリクエストが実際に動かしたコードが' });
}

/** The list of the recent requests of the workspace (最近のリクエスト). */
export function recentRequests(page: Page): Locator {
  return requestPanel(page).getByRole('group').filter({ hasText: /^最近のリクエスト/ });
}

/** The player of the flow above its chart: the controls, and what the request followed answered (for a failure, the throw it ended by). */
export function player(page: Page): Locator {
  return page.getByRole('region', { name: 'フローの再生' });
}

/** What the playback plays, as the player says it (再生している道筋): what the request followed answered (試算, 実行したリクエスト, 開いたリクエスト), else a ready-made way, sides the reader chose, or assumed sides. */
export function wayPlayed(page: Page): Locator {
  return player(page).getByRole('group', { name: '再生している道筋' });
}

/**
 * How the flow is fitted to the request followed, while the playback
 * follows one: a list closed until its summary is clicked. The summary
 * says how many steps of features are left out because the request passed
 * through them (外したステップ（n）), or that every step shows
 * (すべてのステップを表示中); the list names the steps and holds the checkbox
 * that leaves them out (fitToggle).
 */
export function fitList(page: Page): Locator {
  return player(page).getByRole('group').filter({ hasText: /^(外したステップ|すべてのステップを表示中)/ });
}

/** The checkbox that leaves the steps of features the request followed passed through out of the flow: in the list of the steps left out (fitList), so reachable once the list is open. */
export function fitToggle(page: Page): Locator {
  return fitList(page).getByRole('checkbox', { name: '素通りした機能のステップを外す' });
}

/** The list of the steps of features left out of the flow (fitList) while it says how many there are (外したステップ（n）). */
export function passedSteps(page: Page): Locator {
  return player(page).getByRole('group').filter({ hasText: /^外したステップ（\d+）/ });
}

/** The slider of the playback's position; End moves to the last scene and Home to the first. */
export function playbackPosition(page: Page): Locator {
  return player(page).getByRole('slider', { name: '再生の位置' });
}

/** What happens in the scene the playback shows, below the chart or beside it (いまの場面). */
export function sceneShown(page: Page): Locator {
  return page.getByRole('region', { name: 'いまの場面' });
}

/** The button of the card of a flowchart node that goes into a function it calls (`selectTokenSigningKeys()`), once the card shows. */
export function lookInside(page: Page, name: string): Locator {
  return page.getByRole('button', { name: `${name} の中の流れを見る（この図の横に並ぶ）`, exact: true });
}

/** The chart of the flow: the charts of the frames shown, the endpoint's first, on one canvas. */
export function flowChart(page: Page): Locator {
  return page.getByRole('group', { name: 'リクエストの流れのフローチャート' });
}

/** The chart of the inside of a call, drawn beside the chart that calls it (`tokenRequestOf() の中の流れ`). */
export function insideChart(page: Page, name: string): Locator {
  return flowChart(page).getByRole('group', { name: `${name} の中の流れ`, exact: true });
}

/** The button of the bar above the stage that shows and hides what happens in the scene (aria-pressed says which). */
export function sceneToggle(page: Page): Locator {
  return page.getByRole('button', { name: '場面の説明', exact: true });
}

/** The crumbs of the frames down to the one the diagram shows (`GET | POST /login` › `submitLogin()`). */
export function shownFrames(page: Page): Locator {
  return page.getByRole('navigation', { name: '図に出しているフレーム' });
}

/** A node of the flowchart (of any of the frames it shows), by its title (the start of its name, up to `。`). */
export function flowNode(page: Page, title: string): Locator {
  return flowChart(page).getByRole('button', { name: new RegExp(`^${literal(title)}。`) });
}

/** The workspace of the map page of a browser context: the cookie the page sets for the OP's paths. */
export async function workspaceOf(context: BrowserContext): Promise<string> {
  const cookie = (await context.cookies()).find((candidate) => candidate.name === WORKSPACE_COOKIE);
  if (cookie === undefined) throw new Error(`The map page set no ${WORKSPACE_COOKIE} cookie`);
  return cookie.value;
}

/** The ids of the exchanges a workspace recorded, oldest first (`GET /__live/exchanges`). */
export async function exchangeIds(request: APIRequestContext, workspace: string): Promise<string[]> {
  const response = await request.get(`${LIVE_PREFIX}exchanges`, { headers: { [WORKSPACE_HEADER]: workspace } });
  if (!response.ok()) throw new Error(`GET ${LIVE_PREFIX}exchanges answered ${response.status()}`);
  return ((await response.json()) as ExchangeSummary[]).map((exchange) => exchange.id);
}

/** The Authorization header of HTTP Basic for a client (RFC 6749 §2.3.1). */
export function basicAuthorization(clientId: string, secret: string): string {
  return `Basic ${Buffer.from(`${encodeURIComponent(clientId)}:${encodeURIComponent(secret)}`).toString('base64')}`;
}

/** The URL of an authorization request of the confidential client that comes back to the OP's own callback page. */
export function authorizationUrl(baseURL: string): string {
  const url = new URL('/authorize', baseURL);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT.id,
    redirect_uri: new URL(CLIENT.callbackPath, baseURL).href,
    scope: 'openid',
    state: 'e2e-state',
    nonce: 'e2e-nonce',
    code_challenge: PKCE.challenge,
    code_challenge_method: 'S256',
  }).toString();
  return url.href;
}
