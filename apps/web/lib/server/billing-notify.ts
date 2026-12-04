import 'server-only';
import { paymentNotice } from '../billing/admin-notice';
import type { RcEvent } from '../billing/revenuecat';
import { db } from './db';

// 결제·무료 체험 시작을 관리자 앱으로 푸시한다(2026-12-02 사용자). 받는 사람은 관리자(ADMIN_EMAILS, 운영은 xornjs1988@gmail.com)로 로그인한 계정의 모든 기기.
// RevenueCat 웹훅(app/api/billing/revenuecat)이 이벤트를 처음 받았을 때만 부른다(같은 이벤트를 다시 보내도 한 번, recordBillingEvent).
// 설정에서 알림을 꺼 뒀어도 보낸다(브리핑 알림 스위치라서). 알림을 누르면 관리자 > 매출 탭. 같은 소식은 관리자 화면 알림 종에도 뜬다(lib/server/admin-alerts.ts).

/** ADMIN_EMAILS 이메일의 회원 id. 회원 목록을 넘겨 봐야 해서 한 시간 동안 기억한다 */
let admins: { key: string; ids: string[]; until: number } | null = null;
const ADMIN_IDS_TTL_MS = 60 * 60_000;
const PER_PAGE = 1000;

async function adminUserIds(): Promise<string[]> {
  const emails = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (!emails.length) return [];
  const key = emails.join(',');
  if (admins && admins.key === key && admins.until > Date.now()) return admins.ids;
  const want = new Set(emails);
  const ids: string[] = [];
  // 같은 이메일로 구글·애플 계정이 따로 있을 수 있어 끝까지 본다(회원이 수천 명이면 몇 쪽)
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) throw new Error(`관리자 계정 찾기 실패: ${error.message}`);
    for (const u of data.users) if (u.email && want.has(u.email.toLowerCase())) ids.push(u.id);
    if (data.users.length < PER_PAGE) break;
  }
  admins = { key, ids, until: Date.now() + ADMIN_IDS_TTL_MS };
  return ids;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 알릴 이벤트면 관리자 기기로 푸시한다. 잠깐의 실패면 3초 뒤 한 번 더. 실패해도 던지지 않고 남기기만 한다(웹훅 처리와 따로) */
export async function notifyAdminsOfBilling(e: RcEvent, userId: string | null): Promise<void> {
  const notice = paymentNotice(e, userId);
  if (!notice) return;
  try {
    const ids = await adminUserIds();
    if (!ids.length) {
      console.warn('[billing] 관리자 결제 알림: ADMIN_EMAILS 계정이 없어 못 보냄');
      return;
    }
    const { pushToUser } = await import('@maengo/pipeline/push');
    // 관리자 결제 알림도 하루 안에 못 전하면 버린다(2026-12-04 리뷰)
    const msg = { title: notice.title, body: notice.body, path: '/admin?tab=sales', ttlSeconds: 24 * 3600 };
    for (const id of ids) {
      let r = await pushToUser(id, msg);
      if (r.status === 'retry') {
        await sleep(3_000);
        r = await pushToUser(id, msg);
      }
      if (r.status !== 'sent') console.warn('[billing] 관리자 결제 알림 못 보냄', id.slice(0, 8), r.status, r.note);
    }
  } catch (err) {
    console.error('[billing] 관리자 결제 알림 실패', String((err as Error).message ?? err).slice(0, 200));
  }
}
