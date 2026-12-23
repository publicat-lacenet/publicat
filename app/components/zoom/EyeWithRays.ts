import { createLucideIcon } from 'lucide-react'

const EyeWithRays = createLucideIcon('eye-with-rays', [
  ['path', { d: 'M2 14Q12 1 22 14Q12 27 2 14Z', key: 'eye' }],
  ['circle', { cx: '12', cy: '14', r: '3', key: 'pupil' }],
  ['path', { d: 'M12 2v2.2M4.6 4.2l1.5 2M19.4 4.2l-1.5 2', key: 'rays' }],
])

export default EyeWithRays
