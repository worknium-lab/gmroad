// 이 내역서 화면은 다른 화면과 모양이 섞이지 않게 따로 떨어진 칸(shadow root) 안에서 그려짐 → 칸을 찾을 때는 document 대신 이 칸에서 찾음
let at: ShadowRoot | null = null;
export const setRoot = (r: ShadowRoot | null) => { at = r; };
export const dom = (): Document | ShadowRoot => at ?? document;
/** 실제로 누른 요소 (document 에서 들으면 떨어진 칸의 겉 요소로 바뀌어 보임) */
export const hit = (e: Event): Node => (e.composedPath()[0] ?? e.target) as Node;
