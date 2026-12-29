import { toNextJsHandler } from 'better-auth/next-js';
import { auth } from '@/core/auth/auth';

// Better Auth's own endpoints. It does its own origin check, rate limits and session handling.
const handler = (request: Request) => toNextJsHandler(auth()).POST(request);
export { handler as GET, handler as POST };
