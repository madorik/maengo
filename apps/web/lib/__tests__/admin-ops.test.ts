import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deliverySpike, failureReasons, opsAlerts, sourceAlert, TASK_LABEL, type OpsInput, type SourceState, type TaskState } from '../admin-ops';

const kst = (s: string) => new Date(`${s}+09:00`);
const iso = (s: string) => kst(s).toISOString();
const NOW = kst('2026-10-18T09:00:00');

const task = (over: Partial<TaskState> = {}): TaskState => ({
  enabled: true,
  nextRunAt: null,
  runningSince: null,
  lastFinishedAt: iso('2026-10-18T08:59:30'),
  lastStatus: 'ok',
  lastError: null,
  lastStats: null,
  ...over,
});

const base = (over: Partial<OpsInput> = {}): OpsInput => ({
  now: NOW,
  deliveries: task(),
  ingest: task({ enabled: true, lastFinishedAt: iso('2026-10-18T06:03:00'), nextRunAt: iso('2026-10-19T06:00:00') }),
  today: { total: 20, failed: 0, noDevice: 1 },
  noDeviceAvg: 1,
  ...over,
});

const titles = (input: OpsInput) => opsAlerts(input).map((a) => a.title);

test('다 잘 돌면 빨간 줄이 없다', () => {
  assert.deepEqual(titles(base()), []);
});

test('배송이 한 시간 넘게 안 끝났으면(돌고 있지도 않으면) 알린다', () => {
  // 할 일이 있을 때와 매시 정각에만 돌아서(2026-12-04) 정각 하나를 놓친 65분부터
  assert.deepEqual(titles(base({ deliveries: task({ lastFinishedAt: iso('2026-10-18T07:54:00') }) })), ['소식 지급·알림이 한 시간 넘게 돌지 않았어요']);
  assert.deepEqual(titles(base({ deliveries: task({ lastFinishedAt: iso('2026-10-18T08:00:20') }) })), []);
  // 지금 도는 중(5분 안에 시작)이면 기다린다
  assert.deepEqual(titles(base({ deliveries: task({ lastFinishedAt: iso('2026-10-18T07:54:00'), runningSince: iso('2026-10-18T08:57:00') }) })), []);
  // 5분 넘게 붙잡고 있으면 멈춘 것(마지막으로 끝난 지 한 시간이 안 됐어도)
  assert.equal(titles(base({ deliveries: task({ lastFinishedAt: iso('2026-10-18T08:40:00'), runningSince: iso('2026-10-18T08:41:00') }) })).length, 1);
  assert.equal(titles(base({ deliveries: task({ lastFinishedAt: null }) })).length, 1);
  assert.deepEqual(titles(base({ deliveries: task({ lastStatus: 'failed', lastError: 'x' }) })), ['소식 지급·알림 마지막 실행이 실패했어요']);
});

test('오늘 수집이 실패했으면 몇 번째인지와 다시 할 시각을 알린다', () => {
  const failed = task({ lastStatus: 'failed', lastFinishedAt: iso('2026-10-18T06:32:00'), lastError: 'collect: 타임아웃', lastStats: { fails: 2, retryAt: iso('2026-10-18T07:02:00') } });
  const [a] = opsAlerts(base({ ingest: failed }));
  assert.equal(a?.title, '오늘 수집이 실패했어요(2번)');
  assert.match(a!.detail, /collect: 타임아웃/);
  assert.match(a!.detail, /다시 해요/);
  const gaveUp = opsAlerts(base({ ingest: { ...failed, lastStats: { fails: 4, retryAt: null } } }));
  assert.match(gaveUp[0]!.detail, /더 다시 하지 않아요/);
  // 어제 실패는 오늘 실패가 아니다(07시 넘어 오늘 안 돌았으면 그쪽으로 알린다)
  assert.deepEqual(titles(base({ ingest: { ...failed, lastFinishedAt: iso('2026-10-17T06:32:00') } })), ['오늘 수집이 아직 안 돌았어요']);
});

test('07시가 넘도록 오늘 수집이 안 돌았으면 알린다. 꺼 둔 작업은 보지 않는다', () => {
  const stale = task({ lastFinishedAt: iso('2026-10-17T06:03:00') });
  assert.deepEqual(titles(base({ ingest: stale })), ['오늘 수집이 아직 안 돌았어요']);
  assert.deepEqual(titles(base({ now: kst('2026-10-18T06:30:00'), deliveries: task({ lastFinishedAt: iso('2026-10-18T06:29:30') }), ingest: stale })), []);
  assert.deepEqual(titles(base({ ingest: { ...stale, runningSince: iso('2026-10-18T08:58:00') } })), []);
  assert.deepEqual(titles(base({ ingest: { ...stale, enabled: false } })), []);
});

test('실패·기기 없음이 몰리면 알린다', () => {
  assert.deepEqual(deliverySpike({ total: 20, failed: 1, noDevice: 2 }, 1), { failed: false, noDevice: false });
  assert.deepEqual(deliverySpike({ total: 20, failed: 2, noDevice: 3 }, 1), { failed: true, noDevice: true });
  // 많이 보내는 날은 10%까지 봐준다
  assert.equal(deliverySpike({ total: 100, failed: 9, noDevice: 0 }, 0).failed, false);
  assert.equal(deliverySpike({ total: 100, failed: 10, noDevice: 0 }, 0).failed, true);
  // 평소에도 기기 없음이 많으면 두 배가 되어야
  assert.equal(deliverySpike({ total: 100, failed: 0, noDevice: 15 }, 10).noDevice, false);
  assert.equal(deliverySpike({ total: 100, failed: 0, noDevice: 20 }, 10).noDevice, true);
  assert.deepEqual(titles(base({ today: { total: 20, failed: 3, noDevice: 5 } })), ['오늘 소식 지급 실패가 3건이에요', "오늘 '기기 없음'이 평소보다 많아요(5건)"]);
});

test('실패 알림에 이유를 많은 것부터 적는다(2026-11-27 iOS 6건을 DB를 열어야 알았다)', () => {
  const apns = 'FCM 발송 실패(THIRD_PARTY_AUTH_ERROR) — Firebase에 올린 APNs 키가 운영(Production) 환경을 지원하는지 보세요';
  const errors = [apns, apns, apns, '보낼 소식이 없음', apns, apns, apns];
  assert.equal(failureReasons(errors), 'FCM 발송 실패(THIRD_PARTY_AUTH_ERROR) 6건 · 보낼 소식이 없음 1건');
  assert.equal(failureReasons([null, 'a', 'b', 'c', 'd']), '이유 없음 1건 · a 1건 · b 1건 · 그 밖 2건');
  const [a] = opsAlerts(base({ today: { total: 54, failed: 7, noDevice: 0, failedErrors: errors } }));
  assert.equal(a?.title, '오늘 소식 지급 실패가 7건이에요');
  assert.match(a!.detail, /이유: FCM 발송 실패\(THIRD_PARTY_AUTH_ERROR\) 6건/);
  assert.match(a!.detail, /pnpm apns:check/);
  // 이유를 못 읽었으면 예전처럼 볼 곳만
  const [b] = opsAlerts(base({ today: { total: 20, failed: 3, noDevice: 0 } }));
  assert.match(b!.detail, /delivery_jobs\(status='failed'\)/);
});

// 2026-12-27 서비스 점검: 종은 아침 수집 하나만 봐서 다른 작업이 실패해도 아무 데도 안 떴다
const next = iso('2026-10-18T10:00:00');
test('어떤 자동 작업이든 실패·멈춤·차례 넘김이 뜬다. 이름을 모르는 새 작업도', () => {
  const ok = { daily: task({ nextRunAt: next }), report_deep: task({ nextRunAt: next }), deliveries: task({ enabled: false, nextRunAt: iso('2026-10-15T00:00:00') }) };
  assert.deepEqual(titles(base({ tasks: ok })), []);
  const failed = task({ lastStatus: 'failed', lastError: 'collect: 타임아웃', nextRunAt: next, lastStats: { fails: 2, retryAt: iso('2026-10-18T09:20:00') } });
  assert.deepEqual(titles(base({ tasks: { ...ok, ingest_pm: failed, brand_new: failed } })), ['오후 수집 작업이 실패했어요(2번)', 'brand_new 작업이 실패했어요(2번)']);
  assert.match(opsAlerts(base({ tasks: { reports: failed } }))[0]!.detail, /collect: 타임아웃\. .*에 다시 해요/);
  assert.match(opsAlerts(base({ tasks: { reports: { ...failed, lastStats: { fails: 4, retryAt: null } } } }))[0]!.detail, /다시 하기를 다 써서/);
  // 꺼 둔 작업은 보지 않는다
  assert.deepEqual(titles(base({ tasks: { summarize: { ...failed, enabled: false } } })), []);
  assert.deepEqual(titles(base({ tasks: { report_result: task({ nextRunAt: next, runningSince: iso('2026-10-18T08:40:00') }) } })), ['일정 결과 알림 작업이 멈춰 있어요']);
  assert.deepEqual(titles(base({ tasks: { report_result: task({ nextRunAt: iso('2026-10-18T08:50:00'), runningSince: iso('2026-10-18T08:58:00') }) } })), []);
});

test('여러 작업이 같이 차례를 넘기면 스케줄러가 멈춘 것이라 한 줄로 묶는다', () => {
  const late = task({ nextRunAt: iso('2026-10-18T08:10:00') });
  const [a, ...rest] = opsAlerts(base({ tasks: { daily: late, report_deep: late } }));
  assert.equal(rest.length, 0);
  assert.equal(a!.title, '자동 작업 2개가 차례를 넘겼어요');
  assert.match(a!.detail, /하루 정리.*딥리서치 만들기/);
  assert.deepEqual(titles(base({ tasks: { daily: task({ nextRunAt: iso('2026-10-18T08:30:00') }) } })), []);
});

test('성공으로 끝났어도 안에서 실패한 것이 있으면 알린다', () => {
  assert.deepEqual(titles(base({ tasks: { report_deep: task({ nextRunAt: next, lastStats: { made: 1, failed: 0, watchFailed: 0 } }) } })), []);
  const [a] = opsAlerts(base({ tasks: { report_deep: task({ nextRunAt: next, lastStats: { made: 1, failed: 2 } }) } }));
  assert.equal(a!.title, '딥리서치 만들기에서 일부가 실패했어요');
  assert.match(a!.detail, /2건 실패/);
  assert.match(opsAlerts(base({ tasks: { daily: task({ nextRunAt: next, lastStats: { snapshot: { ok: false, error: '표 없음' } } }) } }))[0]!.detail, /표 없음/);
});

test('막히거나 멈춘 기사 출처를 알린다(한국경제가 16일 동안 403이었는데 몰랐다)', () => {
  const src = (over: Partial<SourceState> = {}): SourceState => ({ name: '연합뉴스 경제', failCount: 0, lastOkAt: iso('2026-10-18T06:40:00'), lastItemAt: iso('2026-10-18T06:30:00'), lastError: null, ...over });
  assert.equal(sourceAlert(NOW, [src()]), null);
  // 한두 번 실패는 봐준다
  assert.equal(sourceAlert(NOW, [src({ failCount: 2, lastOkAt: iso('2026-10-17T16:40:00'), lastError: 'HTTP 503' })]), null);
  const dead = src({ name: '한국경제 증권', failCount: 5, lastOkAt: iso('2026-10-16T06:40:00'), lastError: 'HTTP 403' });
  const quiet = src({ name: '멈춘 피드', lastItemAt: iso('2026-10-08T06:30:00') });
  const a = sourceAlert(NOW, [src(), dead, quiet, src({ name: '새 출처', failCount: 4, lastOkAt: null, lastItemAt: null, lastError: 'HTTP 404' })]);
  assert.equal(a!.title, '기사 출처 3곳이 막혔거나 멈췄어요');
  assert.match(a!.detail, /한국경제 증권 2일째 못 받음\(HTTP 403\).*새 출처 4번 못 받음.*멈춘 피드 10일째 새 글 없음/);
  assert.equal(titles(base({ sources: [dead] })).length, 1);
});

test('스케줄러가 돌리는 작업마다 관리자에게 보일 이름이 있다', () => {
  const code = readFileSync(join(import.meta.dirname, '../../../../pipeline/src/scheduler.ts'), 'utf8');
  const names = [.../const ORDER = \[(.+?)\]/.exec(code)![1]!.matchAll(/'(\w+)'/g)].map((m) => m[1]!);
  assert.ok(names.length >= 11);
  assert.deepEqual(names.filter((n) => !TASK_LABEL[n]), []);
});
