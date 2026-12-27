import type { FastifyPluginAsync } from 'fastify';
import { requireAuth } from '../../plugins/authContext.js';
import { createCalendarSlot, listCalendarSlots } from './calendarService.js';
import { createCalendarSlotSchema } from './schemas.js';

export const calendarRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/v1/calendar', async (request) => {
    const auth = requireAuth(request);
    return request.withTenantTx((client) => listCalendarSlots(client, auth));
  });

  fastify.post('/api/v1/calendar', async (request, reply) => {
    const auth = requireAuth(request);
    const body = createCalendarSlotSchema.parse(request.body);
    const slot = await request.withTenantTx((client) => createCalendarSlot(client, auth, body));
    return reply.code(201).send(slot);
  });
};
