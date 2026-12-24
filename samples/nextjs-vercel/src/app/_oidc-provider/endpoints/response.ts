export interface EndpointResponse {
  status: number;
  body?: object;
  text?: string;
  headers?: Record<string, string>;
}

export type ResponseHeaders = Record<string, string>;

export interface StepAnswer {
  kind: 'response';
  response: EndpointResponse;
}
