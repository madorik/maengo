"use server";

import type { Voice } from "@maengo/core/types";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { withBase } from "@/lib/base-path";
import { isRate } from "@/lib/player/rate";
import { allowedOrigin, googleAuthUrl, googleDirectEnabled, LOGIN_TTL_SEC, randomToken, signState, STATE_COOKIE } from "@/lib/server/google-login";
import { YOUTUBE_SCOPE, youtubeInterestsEnabled } from "@/lib/server/youtube-interests";
import { SESSION_COOKIE, SIGNED_IN_HINT } from "@/lib/session-cookie";
import { must, db } from "@/lib/server/db";
import { addToPlaylist, clearPlaylist, isInUserFeed, rebuildFeed, removeFromPlaylist, reorderPlaylist } from "@/lib/server/feed";
import { sharePath } from "@/lib/server/share-token";
import { demoLoginEnabled, demoToolsEnabled, isDemoAccount } from "@/lib/server/demo";
import { entitlements } from "@/lib/server/profile";
import { isMarketKey } from "@/lib/market-board";
import { noteBoosterSignal } from "@/lib/server/booster";
import { currentProfile, demoUserId, requireProfile } from "@/lib/server/session";
import { addLink, releaseLinks, removeLink } from "@/lib/server/links";
import { markReportSeen, weekRailEvents } from "@/lib/server/report";
import { nextResultLine } from "@maengo/core/result";
import { addCustomTopics, addTopics, removeTopic, setGroupPicks } from "@/lib/server/topics";
import { signSession } from "@/lib/session-token";
import { supabaseAuth } from "@/lib/supabase/server";
import { isReportPeriod } from "@maengo/core/report";
import { isPushDay, isPushTime, kstDate, nextPushDay, notifyTimeMs } from "@maengo/core/kst";
import { marketOpenKey } from "@maengo/core/plans";
import type { TopicResult } from "@/lib/types";

const cookieOpts = { sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 } as const;

/**
 * 지금 요청의 주소(구글 로그인 뒤 돌아올 곳). 브라우저가 보낸 Origin을 먼저 쓴다:
 * watalabs.com이 맹고를 프록시하면 호스트 헤더는 maengo.vercel.app이라, 그걸 쓰면 로그인 뒤 다른 도메인으로 간다.
 */
async function origin(): Promise<string> {
  const h = await headers();
  const sent = h.get("origin");
  if (sent && sent !== "null") return sent;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3100";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * 구글·애플: Supabase OAuth로 각 로그인 화면에 보낸다. 돌아오면 /auth/callback이 세션을 만든다.
 * 구글은 GOOGLE_DIRECT_LOGIN=1이면 우리 도메인으로 받는다(구글 화면에 supabase 주소가 안 보이게, lib/server/google-login.ts).
 * 데모(로컬 개발만): OAuth 없이 공용 데모 계정(DEMO_USER_ID)으로 들어간다(서명한 세션 쿠키).
 */
export async function signIn(formData: FormData) {
  const jar = await cookies();
  const provider = formData.get("provider");
  // 구글 콘솔에 등록한 도메인에서 들어왔을 때만. 아니면 아래 Supabase OAuth로
  const from = provider === "google" && googleDirectEnabled() ? allowedOrigin(await origin()) : null;
  if (from) {
    const r = randomToken();
    jar.set(STATE_COOKIE, r, { ...cookieOpts, httpOnly: true, maxAge: LOGIN_TTL_SEC });
    redirect(googleAuthUrl(from, signState({ f: "web", r, o: from })));
  }
  if (provider === "google" || provider === "apple") {
    const supabase = await supabaseAuth();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${await origin()}${withBase("/auth/callback")}`,
        ...(provider === "google" ? { queryParams: { prompt: "select_account" } } : {}),
        // 유튜브 구독으로 관심사 찾기(YOUTUBE_INTERESTS=1): 같은 구글 화면에서 유튜브 읽기 권한도 묻는다
        ...(provider === "google" && youtubeInterestsEnabled() ? { scopes: YOUTUBE_SCOPE } : {}),
      },
    });
    if (error || !data.url) redirect(`/login?error=${provider}`);
    redirect(data.url);
  }
  if (!demoLoginEnabled()) redirect("/login");
  jar.set(SESSION_COOKIE, await signSession({ userId: demoUserId(), provider: "apple" }), { ...cookieOpts, httpOnly: true });
  jar.set(SIGNED_IN_HINT, "1", cookieOpts);
  redirect("/today");
}

export async function signOut() {
  const supabase = await supabaseAuth();
  await supabase.auth.signOut();
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(SIGNED_IN_HINT);
  redirect("/login");
}

// 온보딩(관심 분야 고르기·completeOnboarding)은 2026-11-29에 뺐다: 처음 로그인하면 경제·부동산으로 바로 시작한다(lib/server/onboarding.ts)

/**
 * 계정 삭제(설정 > 계정). auth 사용자를 지우면 프로필·관심사·피드·읽음·피드백·기기 토큰이 함께 지워진다(on delete cascade).
 * 아무도 안 쓰게 된 내 키워드 문구도 지우고(이미 소식 분류에 쓰였으면 FK 때문에 남는다), 아무도 구독하지 않게 된 내 관심 링크 출처는 끈다. 데모 계정은 지우지 않는다.
 */
export async function deleteAccount() {
  const profile = await requireProfile();
  if (isDemoAccount(profile.id)) redirect("/settings#account");
  const mine = (must(await db.from("user_topics").select("topic_id").eq("user_id", profile.id).or("topic_id.like.c-*,topic_id.like.s-*"), "user_topics custom") as { topic_id: string }[]).map((r) => r.topic_id);
  const custom = mine.filter((id) => id.startsWith("c-"));
  const links = mine.filter((id) => id.startsWith("s-"));
  const { error } = await db.auth.admin.deleteUser(profile.id);
  if (error) throw new Error(`계정 삭제: ${error.message}`);
  for (const id of custom) {
    const { count } = await db.from("user_topics").select("user_id", { count: "exact", head: true }).eq("topic_id", id);
    if (!count) await db.from("topics").delete().eq("id", id);
  }
  await releaseLinks(links);
  const jar = await cookies();
  for (const c of jar.getAll()) if (c.name.startsWith("sb-")) jar.delete(c.name);
  jar.delete(SESSION_COOKIE);
  jar.delete(SIGNED_IN_HINT);
  redirect("/login?deleted=1");
}

export interface PushResult {
  enabled: boolean;
  /** 켜지 못했을 때만 */
  error?: string;
}

/**
 * 설정 > 알림 켜고 끄기. 켤 때는 먼저 이 기기를 /api/devices로 등록해 둔다(등록된 기기가 없으면 켜지 않는다).
 * 끄면 그 사람의 기기 토큰을 모두 지워 어느 기기에도 보내지 않는다. 맹고는 알림 시각에 계속 만들어 둔다.
 */
export async function setPushEnabled(enabled: boolean): Promise<PushResult> {
  const profile = await requireProfile();
  const on = enabled === true;
  if (on) {
    const { count } = await db.from("device_tokens").select("token", { count: "exact", head: true }).eq("user_id", profile.id);
    if (!count) return { enabled: false, error: "알림 받을 기기를 등록하지 못했어요. 다시 켜 주세요." };
  }
  must(await db.from("profiles").update({ push_enabled: on }).eq("id", profile.id), "profiles push_enabled");
  if (!on) must(await db.from("device_tokens").delete().eq("user_id", profile.id), "device_tokens");
  revalidatePath("/", "layout");
  return { enabled: on };
}

export interface PushTimeResult {
  /** 저장된 알림 시각 'HH:MM'(못 바꿨으면 그대로인 시각) */
  at: string;
  /** 오늘 그 알림부터 새 시각인지(아니면 다음 알림 날부터) */
  fromToday: boolean;
  /** 새 시각으로 처음 알리는 날: '오늘부터'·'내일부터'·'월요일부터'(토·일·공휴일엔 알림이 없어서, 2026-12-13·12-25) */
  from: string;
  error?: string;
}

/**
 * 설정 > 알림 > 출근길·퇴근길(주말엔 오전·오후) 알림 시각(2026-12-08 사용자 '브리핑은 지금처럼 정해진 시간에 바로 보이더라도, 알림만 설정된 시간으로 보내는거야').
 * 브리핑은 모두 07:10·17:10에 열리고 알림만 이 시각에 간다(10분 단위, core/util/kst.ts PUSH_TIME_RANGE).
 * 오늘 그 알림이 아직 안 갔고 새 시각이 아직 안 지났으면 오늘 줄의 알림 시각도 옮긴다(DB plan_deliveries와 같은 규칙) → 오늘부터, 아니면 내일부터
 */
/**
 * Premium 혜택 보기 마지막 카드의 다음 결과 알림 한 줄(2026-12-09): 이번 주 일정 중 결과 알림이 켜진 가장 가까운 것(오늘 화면 '이번 주 일정' 줄기와 같은 상태).
 * Premium(체험 포함)이 아니거나 남은 일정이 없으면 null(카드는 'Premium 목소리' 문장 그대로)
 */
export async function nextResultAlert(): Promise<string | null> {
  const profile = await requireProfile();
  if (profile.plan !== "plus") return null;
  const events = await weekRailEvents(profile).catch(() => []);
  const next = events.filter((e) => e.on && e.open).sort((a, b) => a.date.localeCompare(b.date))[0];
  return next ? nextResultLine(next, kstDate()) : null;
}

export async function savePushTime(slot: "am" | "pm", value: string): Promise<PushTimeResult> {
  const profile = await requireProfile();
  const s = slot === "pm" ? "pm" : "am";
  const current = profile.pushAt[s];
  if (!isPushTime(s, value)) return { at: current, fromToday: false, from: "", error: "고를 수 없는 시각이에요." };
  const { error } = await db.from("profiles").update(s === "pm" ? { notify_at_pm: value } : { notify_at: value }).eq("id", profile.id);
  if (error) return { at: current, fromToday: false, from: "", error: "알림 시각을 바꾸지 못했어요." };
  const at = notifyTimeMs(value);
  let fromToday = false;
  if (at > Date.now()) {
    const { data: job } = await db.from("delivery_jobs").select("status").eq("user_id", profile.id).eq("date", kstDate()).eq("slot", s).maybeSingle();
    const status = (job as { status: string } | null)?.status;
    // 오늘 줄이 아직 없으면 plan_deliveries가 새 시각으로 만들고, 만드는 중(building)이면 다 만든 뒤 다음 틱에 옮긴다
    if (!status || status === "building") fromToday = true;
    else if (status === "pending" || status === "ready") {
      const moved = await db
        .from("delivery_jobs")
        .update({ notify_at: new Date(at).toISOString(), updated_at: new Date().toISOString() })
        .eq("user_id", profile.id)
        .eq("date", kstDate())
        .eq("slot", s)
        .in("status", ["pending", "ready"])
        .select("status");
      fromToday = !moved.error && (moved.data?.length ?? 0) > 0;
    }
  }
  revalidatePath("/settings");
  const today = kstDate();
  const from = fromToday && isPushDay(today) ? "오늘부터" : `${nextPushDay(today).label}부터`;
  return { at: value, fromToday, from };
}

/**
 * 1분 긴급 브리핑 미리 듣기를 끝까지 들은 Free(2026-12-09 사용자 '3번 띄워'): 핫부스터 까닭 'urgent'를 남긴다(lib/server/booster.ts).
 * 화면은 이 뒤에 팝업이 다시 묻게 한다(components/premium/BoosterPopup.tsx). 핫부스터 대상이 아니면 아무 일도 없다
 */
export async function noteUrgentPreviewDone(): Promise<void> {
  const profile = await requireProfile();
  if (entitlements(profile).audio) return;
  await noteBoosterSignal(profile, "urgent");
}

/**
 * Free가 리포트 화면을 실제로 봤다: 핫부스터 신호 'report'(2026-12-01, lib/server/booster.ts). 전엔 리포트 페이지를 그릴 때 셌는데,
 * 아래 메뉴가 리포트를 미리 받아 두면서(2026-12-09) 보지 않아도 그려지게 돼 화면에 뜬 뒤 부른다(components/report/ReportClient.tsx ReportVisit)
 */
export async function noteReportVisit(): Promise<void> {
  const profile = await requireProfile();
  if (entitlements(profile).reports) return;
  await noteBoosterSignal(profile, "report");
}

/**
 * Free가 증시에서 가려진 지난 날 분석을 열었다: 핫부스터 신호 'market'(2026-12-26 사용자 '증시 메뉴에도 넣어', lib/server/booster.ts).
 * 화면에 뜬 뒤 부른다(components/market/MarketVisit.tsx). 화면이 보낸 값은 시장 이름·날짜 꼴만 받는다
 */
export async function noteMarketLocked(market: string, day: string): Promise<void> {
  if (!isMarketKey(market) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
  const profile = await requireProfile();
  if (entitlements(profile).reports) return;
  await noteBoosterSignal(profile, "market", marketOpenKey(market, day, Date.now()));
}

// ---- 플레이리스트(Premium). 담기는 보관함 '골라 듣기', 고치기는 /playlist ----

/** 담기. 끝나면 플레이리스트 화면으로 간다(담은 결과가 거기 보인다) */
export async function playlistAdd(ids: number[]) {
  const profile = await requireProfile();
  if (!entitlements(profile).audio) redirect("/premium");
  await addToPlaylist(profile, ids.filter((n) => Number.isInteger(n) && n > 0));
  revalidatePath("/playlist");
  redirect("/playlist");
}

export async function playlistRemove(clusterId: number) {
  const profile = await requireProfile();
  await removeFromPlaylist(profile, clusterId);
  revalidatePath("/playlist");
}

/** 끌어서 바꾼 순서 저장 */
export async function playlistReorder(ids: number[]) {
  const profile = await requireProfile();
  await reorderPlaylist(profile, ids.filter((n) => Number.isInteger(n) && n > 0));
  revalidatePath("/playlist");
}

export async function playlistClear() {
  const profile = await requireProfile();
  await clearPlaylist(profile);
  revalidatePath("/playlist");
}

/**
 * 되돌리기(빼기·비우기 바로 뒤의 알림): back을 다시 담고 order(뺄 때 보이던 순서)대로 맞춘다.
 * 이미 담긴 건 다시 담지 않아 겹치지 않고, order에 없는 것(그사이 다른 곳에서 담은 것)은 뒤에 둔다
 */
export async function playlistRestore(back: number[], order: number[]) {
  const profile = await requireProfile();
  if (!entitlements(profile).audio) return;
  const valid = (ids: unknown) => (Array.isArray(ids) ? ids.filter((n): n is number => Number.isInteger(n) && n > 0) : []);
  await addToPlaylist(profile, valid(back));
  await reorderPlaylist(profile, valid(order));
  revalidatePath("/playlist");
}

const VOICES: Voice[] = ["f", "m"];

export async function savePlayerPrefs(prefs: { voice?: Voice; autoNext?: boolean; skipRead?: boolean; rate?: number }) {
  const profile = await currentProfile();
  if (!profile) return;
  const patch: Record<string, unknown> = {};
  if (prefs.voice && VOICES.includes(prefs.voice)) patch.voice = prefs.voice;
  if (typeof prefs.autoNext === "boolean") patch.auto_next = prefs.autoNext;
  if (typeof prefs.skipRead === "boolean") patch.skip_read = prefs.skipRead;
  if (isRate(prefs.rate)) patch.playback_rate = prefs.rate;
  if (Object.keys(patch).length) must(await db.from("profiles").update(patch).eq("id", profile.id), "profiles prefs");
}

/**
 * 관심사 고치기(내 관심 키워드 화면). 넷 중 하나가 온다.
 * group+pick: 분야 하나에서 고른 것 통째로 정하기 / add: 관심사 켜기(뉴스 분야) / remove: 관심사 끄기(내 키워드 포함) /
 * text: 적은 말 넣기(사전에 있으면 그 관심사, 없으면 내 키워드). rename이 같이 오면 그 내 키워드 칸을 적은 말로 바꾼다
 */
export async function editTopics(_prev: TopicResult | null, formData: FormData): Promise<TopicResult | null> {
  const profile = await requireProfile();
  let result: TopicResult | null = null;
  const text = formData.get("text");
  const add = formData.get("add");
  const remove = formData.get("remove");
  const group = formData.get("group");
  if (typeof group === "string") result = await setGroupPicks(profile, group, String(formData.get("pick") ?? ""));
  else if (typeof add === "string") result = await addTopics(profile, [add]);
  else if (typeof remove === "string") result = await removeTopic(profile, remove);
  else if (typeof text === "string") {
    const rename = formData.get("rename");
    result = await addCustomTopics(profile, text, typeof rename === "string" ? rename : undefined);
  }
  revalidatePath("/keywords");
  return result;
}

/** 리포트를 열었다: 오늘 화면의 '리포트가 나왔어요' 카드를 거둔다(lib/server/report.ts) */
/** 리포트를 열었다. 받은 알림 목록(종)에 남은 안 읽은 수(못 정하면 null) */
export async function reportSeen(period: string, start: string): Promise<number | null> {
  const profile = await requireProfile();
  if (!isReportPeriod(period) || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
  return markReportSeen(profile, period, start);
}

/** 내 관심 키워드 > 내 관심 링크 칸: 빼기(removeLink, ✕ 버튼)가 먼저, 아니면 그 칸(slot)에 주소 넣기(link). 결과 모양은 관심사와 같다 */
export async function editLinks(_prev: TopicResult | null, formData: FormData): Promise<TopicResult | null> {
  const profile = await requireProfile();
  let result: TopicResult | null = null;
  const remove = formData.get("removeLink");
  const link = formData.get("link");
  if (typeof remove === "string") result = await removeLink(profile, remove);
  else if (typeof link === "string") result = await addLink(profile, link, Number(formData.get("slot")));
  revalidatePath("/keywords");
  return result;
}

/** 글 화면 '공유': 이 사람이 받은 소식이면 공유 주소(/s/<토큰>, basePath 없이). 받은 적 없는 소식이면 null(아무 글이나 주소를 만들지 못하게) */
export async function shareLinkFor(clusterId: number): Promise<string | null> {
  const profile = await requireProfile();
  if (!Number.isSafeInteger(clusterId) || clusterId <= 0) return null;
  if (!(await isInUserFeed(profile, clusterId))) return null;
  return sharePath(clusterId);
}

// ---- 데모 도구(설정 화면, 로컬 개발만). 플랜 바꾸기는 결제가 붙어 지웠다(2026-10-14) ----

/** 오늘 피드를 이미 요약된 소식으로 다시 고른다(LLM 호출 없음) */
export async function demoRebuildFeed() {
  if (!demoToolsEnabled()) return;
  const profile = await requireProfile();
  await rebuildFeed(profile);
  revalidatePath("/", "layout");
}

/** 읽음·피드백을 지우고 토픽 가중치를 1로 되돌린 뒤 오늘 피드를 다시 고른다 */
export async function demoReset() {
  if (!demoToolsEnabled()) return;
  const profile = await requireProfile();
  must(await db.from("feedback").delete().eq("user_id", profile.id), "feedback reset");
  must(await db.from("reads").delete().eq("user_id", profile.id), "reads reset");
  must(await db.from("user_topics").update({ weight: 1 }).eq("user_id", profile.id), "weights reset");
  await rebuildFeed(profile);
  revalidatePath("/", "layout");
}
