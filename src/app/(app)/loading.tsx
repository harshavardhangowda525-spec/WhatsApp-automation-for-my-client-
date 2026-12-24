import { Skel } from '@/components/static'

export default function Loading() {
  return <div role="status" aria-label="Loading"><Skel className="mb-7 h-7 w-44" /><div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skel key={i} className="h-20" />)}</div><Skel className="h-80" /></div>
}
