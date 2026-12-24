import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { bool, formObject } from '@/app/actions/lib'

describe('dashboard forms', () => {
  it('reads an unticked checkbox, which browsers omit, as off', () => {
    const schema = z.object({ a: bool, b: bool }); const fd = new FormData(); fd.set('b', 'on')
    expect(schema.parse(formObject(fd))).toEqual({ a: false, b: true })
  })
  it('collects repeated fields and ignores framework keys', () => {
    const fd = new FormData(); fd.append('x[]', '1'); fd.append('x[]', '2'); fd.append('x[]', ''); fd.append('$ACTION', 'z')
    expect(formObject(fd)).toEqual({ x: ['1', '2'] })
  })
})
