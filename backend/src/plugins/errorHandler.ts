import fp from 'fastify-plugin';
import {
  PROBLEM_CONTENT_TYPE,
  ProblemError,
  buildProblem,
  toProblemResponse,
} from '../lib/errors.js';

export const errorHandlerPlugin = fp(
  async (fastify) => {
    fastify.setErrorHandler((error, request, reply) => {
      const { statusCode, headers, body } = toProblemResponse(error, request.url);

      if (statusCode >= 500) {
        if (error instanceof ProblemError) {
          request.log.warn({ statusCode, code: error.code }, 'problem response');
        } else {
          request.log.error({ err: error }, 'unhandled request error');
        }
      } else {
        request.log.debug({ statusCode }, 'request rejected');
      }

      reply.code(statusCode).headers(headers).send(body);
    });

    fastify.setNotFoundHandler((request, reply) => {
      reply
        .code(404)
        .headers({ 'content-type': PROBLEM_CONTENT_TYPE })
        .send(
          buildProblem(404, 'not-found', 'The requested resource could not be found.', {
            instance: request.url,
          }),
        );
    });
  },
  { name: 'error-handler' },
);
