// 관리자 통계 DB 함수의 세는 기준(2026-12-29 사용자 '재방문율이랑 리텐션 수치 계산값 맞아?' → '응 이대로 고쳐줘').
// 함수는 마이그레이션에서 통째로 다시 쓰므로, 나중에 옛 정의를 베껴 고치면 기준이 되돌아간다. 가장 나중 정의를 읽어 막는다.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { HEARD_FROM } from '../admin-stats';

const DIR = join(import.meta.dirname, '../../../../supabase/migrations');
/** 그 함수를 마지막으로 만든 마이그레이션의 정의 */
function latest(name: string): string {
  const head = new RegExp(`create or replace function public\\.${name}\\(`, 'gi');
  const file = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().findLast((f) => readFileSync(join(DIR, f), 'utf8').search(head) >= 0)!;
  const sql = readFileSync(join(DIR, file), 'utf8');
  const at = [...sql.matchAll(head)].at(-1)!.index;
  return sql.slice(at, at + sql.slice(at).search(/\n\$(?:function)?\$;/));
}

for (const name of ['admin_rates', 'admin_members'])
  test(`${name}: 7~13일·30~36일은 그 기간이 다 지난 사람만 센다`, () => {
    const sql = latest(name);
    for (const [first, last] of [[7, 13], [30, 36]]) {
      assert.match(sql, new RegExp(`between c\\.sd \\+ ${first} and c\\.sd \\+ ${last}`));
      assert.match(sql, new RegExp(`sd \\+ ${last} < today`));
      assert.doesNotMatch(sql, new RegExp(`sd \\+ ${first} < today`), '첫날만 지난 사람을 세면 아직 올 날이 남은 사람도 안 온 것이 된다');
    }
  });

test('admin_rates: 재방문율은 고른 기간이 아니라 어제까지 7일', () => {
  const sql = latest('admin_rates');
  const body = sql.slice(sql.indexOf('begin'));
  assert.match(body, /a\.d between yd - 6 and yd\) as c/);
  assert.match(body, /a\.d between yd - 13 and yd - 7\) as p,/);
  assert.doesNotMatch(body, /p_from/);
});

test('admin_stay: 가입하고 14일이 다 지난 사람만 세고, 기간은 어제까지 7일씩', () => {
  const sql = latest('admin_stay');
  // 덜 지난 사람을 넣으면 아직 올 날이 남은 사람도 떠난 것이 된다
  assert.match(sql, /t\.today - 14 as sd_to/);
  assert.match(sql, /m\.sd between k\.sd_from and k\.sd_to/);
  assert.match(sql, /between m\.sd \+ 7 and m\.sd \+ 13/);
  // 끝나지 않은 오늘은 매주 온 회원에 넣지 않는다
  assert.match(sql, /k\.yd - 7 \* g\.i/);
  assert.match(sql, /not exists \(select 1 from public\.internal_users/);
  // 들은 기록이 남기 시작한 날은 화면(HEARD_FROM)과 같아야 한다. 그 전 가입자는 들었어도 안 들은 사람으로 잡힌다
  assert.equal(sql.split(`date '${HEARD_FROM}'`).length - 1, 2);
});

test('library_page: 북마크한 소식은 14일이 지나도 보관함에 보인다(2027-01-02, 함수를 다시 만들며 빠진 적이 있다)', () => {
  assert.match(latest('library_page'), /f\.date >= p_from\s+or exists \(select 1 from public\.reads rs where rs\.user_id = p_user and rs\.cluster_id = f\.cluster_id and rs\.starred\)/);
});

test('admin_features: 브리핑 듣기는 앵커 브리핑도 센다(2027-01-02)', () => {
  const sql = latest('admin_features');
  assert.match(sql.slice(sql.indexOf('  ls as ('), sql.indexOf('  stp as (')), /from public\.anchor_listens/);
});
