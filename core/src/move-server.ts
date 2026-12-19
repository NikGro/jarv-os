import { createMoveRelay } from './move-relay.js';
const server = createMoveRelay();
server.listen(Number(process.env.PORT ?? 8080), '0.0.0.0');
