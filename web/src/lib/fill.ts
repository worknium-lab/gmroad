import { useEffect, useState } from 'react';
/** 화면 높이에 맞춰 고정하는 칸: 지금 위치부터 화면 아래까지의 높이를 --H 로 넣음 (좁은 화면에서는 CSS가 쓰지 않음). 돌려주는 값을 ref 에 넣음 */
export function useFill<T extends HTMLElement>(min = 420) {
  const [el, setEl] = useState<T | null>(null);                                  // 불러온 뒤에 나타나는 칸도 맞추려고 상태로 둠
  useEffect(() => {
    if (!el) return;
    const fit = () => { const top = el.getBoundingClientRect().top + window.scrollY; el.style.setProperty('--H', Math.max(min, window.innerHeight - top - 24) + 'px'); };
    fit();
    const ro = new ResizeObserver(fit);                                          // 위쪽 상자 · 안내 줄의 높이가 바뀌어도 다시 맞춤
    ro.observe(document.body); for (let x = el.previousElementSibling; x; x = x.previousElementSibling) ro.observe(x);
    window.addEventListener('resize', fit);
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, [el]);
  return setEl;
}
