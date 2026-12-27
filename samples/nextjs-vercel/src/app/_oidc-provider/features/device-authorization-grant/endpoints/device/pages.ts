import type { EndpointInput, ProviderResponse, ProviderRoute } from '../../../../endpoints/handler';
import {
  deviceApprovalRequestOf,
  deviceDecisionSubmissionOf,
  deviceUserCodeQueryOf,
  deviceUserCodeSubmissionOf,
} from '../../request';
import { respond } from './screens';
import { prepareDeviceApproval } from './steps/prepare-approval';
import { prepareDeviceUserCodeForm } from './steps/prepare-user-code-form';
import { submitDeviceDecision } from './steps/submit-decision';
import { submitDeviceUserCode } from './steps/submit-user-code';

export const deviceRoute = { path: '/device', handlers: { GET: showDeviceVerification, POST: submitUserCode } } satisfies ProviderRoute;
export const deviceApproveRoute = { path: '/device/approve', handlers: { GET: showDeviceApproval, POST: decideDevice } } satisfies ProviderRoute;

async function showDeviceVerification({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [prepare-user-code-form] ユーザーコードの入力フォームを用意する — RFC 8628 §3.3.1
  const outcome = prepareDeviceUserCodeForm(deviceUserCodeQueryOf(request));

  return respond(deps.config, outcome);
}

async function submitUserCode({ request, deps }: EndpointInput): Promise<ProviderResponse> {
  // [submit-user-code] user_code を照合し、このブラウザを結び付ける — RFC 8628 §3.3
  const outcome = await submitDeviceUserCode(deps, await deviceUserCodeSubmissionOf(request));

  return respond(deps.config, outcome);
}

async function showDeviceApproval({ request, deps, edge }: EndpointInput): Promise<ProviderResponse> {
  // [prepare-approval] ログインを求め、承認画面を用意する — RFC 8628 §3.3
  const outcome = await prepareDeviceApproval(deps, deviceApprovalRequestOf(request, edge));

  return respond(deps.config, outcome);
}

async function decideDevice({ request, deps, edge }: EndpointInput): Promise<ProviderResponse> {
  // [submit-decision] デバイスを承認または拒否する — RFC 8628 §3.3
  const outcome = await submitDeviceDecision(deps, await deviceDecisionSubmissionOf(request, edge));

  return respond(deps.config, outcome);
}
