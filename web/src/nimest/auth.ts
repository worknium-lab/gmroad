// 니메스트의 로그인 자리를 지엠로드 로그인으로 이음 (확정 기록의 이름 · 확정 비밀번호 재설정 때 본인 확인)
let who = { name: '', email: '', admin: false };
export const setUser = (u: typeof who) => { who = u; };
export const loginName = () => who.name;
export const adminUser = () => who.admin;
export async function reauth(pw: string): Promise<string | null> {
  if (!who.email) return '로그인한 계정을 찾지 못했습니다';
  try { const { checkPassword } = await import('../lib/supabase'); await checkPassword(who.email, pw); return null; } catch (e) { return (e as Error).message; }
}
