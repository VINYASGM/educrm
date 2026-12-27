import { ZodError } from 'zod';

export const PROBLEM_CONTENT_TYPE = 'application/problem+json; charset=utf-8';

export interface ProblemFieldError {
  field: string;
  message: string;
  code?: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  errors?: ProblemFieldError[];
}

export interface ProblemResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: ProblemDetails;
}

const STATUS_TITLES: Readonly<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  410: 'Gone',
  413: 'Content Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Content',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

const SAFE_STATUS_DETAILS: Readonly<Record<number, { code: string; detail: string }>> = {
  400: { code: 'bad-request', detail: 'The request is malformed or contains invalid parameters.' },
  401: { code: 'unauthorized', detail: 'Authentication is required to access this resource.' },
  403: { code: 'forbidden', detail: 'You do not have permission to perform this action.' },
  404: { code: 'not-found', detail: 'The requested resource could not be found.' },
  405: { code: 'method-not-allowed', detail: 'The HTTP method is not supported for this resource.' },
  409: { code: 'conflict', detail: 'The request conflicts with the current state of the resource.' },
  410: { code: 'gone', detail: 'The requested resource is no longer available.' },
  413: { code: 'payload-too-large', detail: 'The request payload exceeds the allowed size limit.' },
  415: { code: 'unsupported-media-type', detail: 'The request media type is not supported.' },
  422: { code: 'validation-error', detail: 'The request could not be processed.' },
  429: { code: 'rate-limited', detail: 'Too many requests. Please retry later.' },
  500: { code: 'internal-error', detail: 'An unexpected error occurred.' },
  503: { code: 'service-unavailable', detail: 'The service is temporarily unavailable.' },
};

export function problemTitle(status: number): string {
  return STATUS_TITLES[status] ?? (status >= 500 ? 'Server Error' : 'Request Error');
}

export function problemType(code: string): string {
  return `/problems/${encodeURIComponent(code)}`;
}

export interface ProblemOptions {
  title?: string;
  instance?: string;
  errors?: ProblemFieldError[];
  headers?: Record<string, string>;
}

export type ProblemErrorOptions = ProblemOptions;

export class ProblemError extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly detail: string;
  readonly errors?: ProblemFieldError[];
  readonly instance?: string;
  readonly headers: Record<string, string>;

  constructor(status: number, code: string, detail: string, options: ProblemErrorOptions = {}) {
    super(detail);
    this.name = 'ProblemError';
    this.status = status;
    this.code = code;
    this.title = options.title ?? problemTitle(status);
    this.detail = detail;
    this.errors = options.errors;
    this.instance = options.instance;
    this.headers = options.headers ?? {};
  }

  toProblem(instance?: string): ProblemDetails {
    const resolvedInstance = instance ?? this.instance;
    return buildProblem(this.status, this.code, this.detail, {
      title: this.title,
      instance: resolvedInstance,
      errors: this.errors,
    });
  }
}

export function buildProblem(
  status: number,
  code: string,
  detail: string,
  options: ProblemOptions = {},
): ProblemDetails {
  const problem: ProblemDetails = {
    type: problemType(code),
    title: options.title ?? problemTitle(status),
    status,
    detail,
  };
  if (options.instance !== undefined) {
    problem.instance = options.instance;
  }
  if (options.errors !== undefined && options.errors.length > 0) {
    problem.errors = options.errors;
  }
  return problem;
}

export function problem(
  status: number,
  code: string,
  detail: string,
  options: ProblemOptions = {},
): ProblemDetails {
  return buildProblem(status, code, detail, options);
}

function zodErrorToFields(error: ZodError): ProblemFieldError[] {
  return error.issues.map((issue) => {
    const field = issue.path.length > 0 ? issue.path.map(String).join('.') : '(root)';
    const rawMessage = typeof issue.message === 'string' ? issue.message : 'Invalid value';
    return {
      field,
      code: issue.code,
      message: rawMessage.slice(0, 200),
    };
  });
}

function isHttpStatus(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 400 && value <= 599;
}

function extractStatusCarrier(error: unknown): number | undefined {
  if (error === null || typeof error !== 'object') {
    return undefined;
  }
  const candidate = error as { statusCode?: unknown; status?: unknown };
  if (isHttpStatus(candidate.statusCode)) {
    return candidate.statusCode;
  }
  if (isHttpStatus(candidate.status)) {
    return candidate.status;
  }
  return undefined;
}

function genericProblemForStatus(status: number, instance?: string): ProblemDetails {
  const safe = SAFE_STATUS_DETAILS[status];
  const code = safe?.code ?? (status >= 500 ? 'server-error' : 'request-error');
  const detail = safe?.detail ?? (status >= 500 ? 'An unexpected error occurred.' : 'The request could not be processed.');
  return buildProblem(status, code, detail, { instance });
}

export function toProblemResponse(error: unknown, instance?: string): ProblemResponse {
  if (error instanceof ProblemError) {
    return {
      statusCode: error.status,
      headers: {
        'content-type': PROBLEM_CONTENT_TYPE,
        ...error.headers,
      },
      body: error.toProblem(instance),
    };
  }

  if (error instanceof ZodError) {
    const fields = zodErrorToFields(error);
    return {
      statusCode: 422,
      headers: { 'content-type': PROBLEM_CONTENT_TYPE },
      body: buildProblem(422, 'validation-error', 'Request validation failed.', {
        title: 'Validation Failed',
        instance,
        errors: fields,
      }),
    };
  }

  const carriedStatus = extractStatusCarrier(error);
  if (carriedStatus !== undefined) {
    return {
      statusCode: carriedStatus,
      headers: { 'content-type': PROBLEM_CONTENT_TYPE },
      body: genericProblemForStatus(carriedStatus, instance),
    };
  }

  return {
    statusCode: 500,
    headers: { 'content-type': PROBLEM_CONTENT_TYPE },
    body: genericProblemForStatus(500, instance),
  };
}
