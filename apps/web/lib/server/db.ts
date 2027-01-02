import 'server-only';
import { createClient } from '@supabase/supabase-js';

// 서버 전용 Supabase 클라이언트(service role, RLS를 거치지 않음). 모든 조회에 user_id 조건을 직접 건다.
// 애플·구글 로그인이 붙으면 유저 세션 클라이언트(@supabase/ssr)로 바꿔 RLS가 지키게 한다.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY가 없어요(.env.local)');

export const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

/** 표를 끝까지 읽는다. API는 한 번에 1,000줄까지만 주고(supabase max_rows) .limit(20000)이라고 적어도 잘린다. 차례가 흔들리지 않게 order를 꼭 건다 */
export async function readAll<T>(query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, what: string, page = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += page) {
    const rows = must(await query(from, from + page - 1), what) as T[] | null;
    out.push(...(rows ?? []));
    if ((rows?.length ?? 0) < page) return out;
  }
}

export function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}
