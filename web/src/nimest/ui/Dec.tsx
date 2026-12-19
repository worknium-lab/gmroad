import { useState, type InputHTMLAttributes } from 'react';

/** 숫자 칸 — 쓰는 동안은 쓴 글자를 그대로 둔다 ("0." 이 0 으로 되돌아가 소수점을 못 쓰는 일이 없게) */
export function Dec({ value, onChange, onBlur, onFocus, ...rest }: InputHTMLAttributes<HTMLInputElement> & { value: number }) {
  const [t, setT] = useState<string | null>(null);
  return <input inputMode="decimal" autoComplete="off" {...rest} value={t ?? value}
    onFocus={(e) => { e.target.select(); onFocus?.(e); }}
    onChange={(e) => { e.target.value = e.target.value.replace(/[^0-9.-]/g, ''); setT(e.target.value); onChange?.(e); }}
    onBlur={(e) => { setT(null); onBlur?.(e); }} />;
}
