import { handle } from '@/lib/resources/api'

export function POST(request: Request) { return handle(request, undefined, false, true) }
