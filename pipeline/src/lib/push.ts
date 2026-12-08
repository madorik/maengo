import { check, db } from './db';
import { env } from './env';
import { errorNote, failureCodes, fcmReady, sendPush, type PushMessage, type PushOutcome } from './fcm';
import { mapLimit } from './limit';

// 한 사람의 모든 기기로 푸시를 보낸다(배송 알림, 체험 끝 알림). 그 토큰 문제로 실패한 토큰만 지운다(lib/fcm.ts classifyFcmError).

export type UserPushResult =
  | { status: 'sent' }
  /** 보낼 기기가 없다(토큰 없음·모두 죽은 토큰·FCM 설정 없음) */
  | { status: 'no_device'; note: string }
  /** 잠깐의 실패(429·5xx·인증·네트워크): 잠시 뒤 다시 보내 볼 만하다 */
  | { status: 'retry'; note: string }
  /** 다시 보내도 같은 실패(APNs 인증 키 없음·메시지 모양 등). 토큰은 둔다 */
  | { status: 'error'; note: string };

/** 받은 알림 목록에서 다시 보는 기간(이보다 오래된 줄은 보낼 때 지운다). 2026-12-04 사용자 '보관기간 14일이야': 30일 → 14일 */
const KEEP_DAYS = 14;

/**
 * 받은 알림 목록(notifications, 2026-12-02 사용자 '내가 받은 알림 목록에서 다시 볼 수 있게')에 남긴다. 알림을 꺼 둔 사람에게도 부른다(푸시 없이 목록에만).
 * 출퇴근 브리핑은 푸시와 따로 브리핑이 열리는 때 남긴다(pipeline/src/deliveries.ts). once: 이 경로로 시작하는 줄이 이미 있으면 남기지 않는다(같은 브리핑은 한 줄).
 * 남기지 못해도(표가 아직 없는 등) 알림 보내기는 그대로 성공으로 둔다
 */
export async function rememberNotification(userId: string, msg: Pick<PushMessage, 'title' | 'body' | 'path'>, { once }: { once?: string } = {}): Promise<void> {
  try {
    if (once) {
      const { data, error } = await db.from('notifications').select('id').eq('user_id', userId).like('path', `${once}%`).limit(1);
      if (error) throw new Error(error.message);
      if (data?.length) return;
    }
    const { error } = await db.from('notifications').insert({ user_id: userId, title: msg.title, body: msg.body, path: msg.path });
    if (error) throw new Error(error.message);
    await db.from('notifications').delete().eq('user_id', userId).lt('created_at', new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString());
  } catch (e) {
    console.warn(`[push] 받은 알림 남기기 실패: ${String((e as Error).message ?? e).slice(0, 120)}`);
  }
}

/**
 * 한 사람에게 보내고, 받은 알림 목록(종)에도 남긴다. 목록은 푸시가 닿았는지와 상관없이 남긴다: 기기가 없거나 토큰이 다 죽었거나
 * 다시 해도 안 되는 실패여도(2026-12-08 사용자 '푸시 꺼둬도 종 알림 쌓게해주자. 그래야 뭐가 들어왔었는지 알수있지').
 * 잠깐의 실패(retry)면 부른 쪽이 다시 보내니 그때 남긴다. remember: false면 남기지 않는다(출퇴근 브리핑은 deliveries.ts가 브리핑이 열리는 때 따로 남긴다)
 */
export async function pushToUser(userId: string, msg: PushMessage, { remember = true }: { remember?: boolean } = {}): Promise<UserPushResult> {
  const r = await deliver(userId, msg);
  if (remember && r.status !== 'retry') await rememberNotification(userId, msg);
  return r;
}

async function deliver(userId: string, msg: PushMessage): Promise<UserPushResult> {
  const tokens = (check(await db.from('device_tokens').select('token').eq('user_id', userId), 'device_tokens') as { token: string }[]).map((t) => t.token);
  if (!tokens.length) return { status: 'no_device', note: '등록된 기기 없음' };
  if (!fcmReady()) return { status: 'no_device', note: 'FCM 서비스 계정 없음' };
  let thrown = '';
  const results = await mapLimit(tokens, 5, (t) =>
    sendPush(t, msg, env.siteUrl).catch((e): PushOutcome => {
      // 인증(접근 토큰 받기)·네트워크 실패는 던진다: 잠깐의 실패로 본다
      thrown = String((e as Error).message ?? e).slice(0, 120);
      return { result: 'retry' };
    }),
  );
  const kinds = results.map((r) => r.result);
  const dead = tokens.filter((_, i) => kinds[i] === 'dead');
  if (dead.length) await db.from('device_tokens').delete().in('token', dead);
  if (kinds.includes('ok')) return { status: 'sent' };
  if (kinds.includes('retry')) return { status: 'retry', note: thrown || `FCM 잠깐 실패(${failureCodes(results, 'retry') || '429·5xx·인증'})` };
  if (kinds.includes('error')) return { status: 'error', note: errorNote(failureCodes(results, 'error')) };
  return { status: 'no_device', note: '살아 있는 기기 토큰 없음' };
}
