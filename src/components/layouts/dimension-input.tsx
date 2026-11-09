'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';

/** Keep partial edits local so clearing a field never collapses the plan to zero. */
export function DimensionInput({ value, onValueChange, min, max, ...props }: Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'min' | 'max'> & { value: number; onValueChange: (value: number) => void; min: number; max: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <Input {...props} type="number" min={min} max={max} value={draft ?? value}
    onChange={e => {
      setDraft(e.target.value);
      const next = e.target.valueAsNumber;
      if (Number.isFinite(next) && next >= min && next <= max && next !== value) onValueChange(next);
    }}
    onBlur={() => setDraft(null)}
    onKeyDown={e => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation(); setDraft(null); e.currentTarget.blur();
      }
    }}
  />;
}
