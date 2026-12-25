import type { EndpointInput, ProviderResponse, ProviderRoute } from '../../../../endpoints/handler';
import {
  deviceDecisionSubmissionOf,
  deviceLoginSubmissionOf,
  deviceUserCodeQueryOf,
  deviceUserCodeSubmissionOf,
} from '../../request';
import { respond } from './screens';
import { prepareDeviceUserCodeForm } from './steps/prepare-user-code-form';
import { submitDeviceDecision } from './steps/submit-decision';
import { submitDeviceLogin } from './steps/submit-login';
import { submitDeviceUserCode } from './steps/submit-user-code';

export const deviceRoute = { path: '/device', handlers: { GET: showDeviceVerification, POST: submitUserCode } } satisfies ProviderRoute;
export const deviceLoginRoute = { path: '/device/login', handlers: { POST: signInDevice } } satisfies ProviderRoute;
export const deviceApproveRoute = { path: '/device/approve', handlers: { POST: decideDevice } } satisfies ProviderRoute;

async function showDeviceVerification({ request }: EndpointInput): Promise<ProviderResponse> {
  // [prepare-user-code-form] ユーザーコードの入力フォームを用意する — RFC 8628 §3.3.1
  const outcome = prepareDeviceUserCodeForm(deviceUserCodeQueryOf(request));

  return respond(outcome);
}

async function submitUserCode({ request, deps, edge }: EndpointInput): Promise<ProviderResponse> {
  // [submit-user-code] user_code を照合し、このブラウザを結び付ける — RFC 8628 §3.3
  const outcome = await submitDeviceUserCode(deps, await deviceUserCodeSubmissionOf(request, edge));

  return respond(outcome);
}

async function signInDevice({ request, deps, edge }: EndpointInput): Promise<ProviderResponse> {
  // [submit-login] このブラウザでエンドユーザーをログインさせる — RFC 8628 §3.3
  const outcome = await submitDeviceLogin(deps, await deviceLoginSubmissionOf(request, edge));

  return respond(outcome);
}

async function decideDevice({ request, deps, edge }: EndpointInput): Promise<ProviderResponse> {
  // [submit-decision] デバイスを承認または拒否する — RFC 8628 §3.3
  const outcome = await submitDeviceDecision(deps, await deviceDecisionSubmissionOf(request, edge));

  return respond(outcome);
}
