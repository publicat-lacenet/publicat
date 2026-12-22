import { handle } from '@/lib/resources/api'

export function POST(request: Request) { return handle(request, undefined, true) }
export const PATCH = POST
export const DELETE = POST
