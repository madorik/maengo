// 앱 리뷰 보기·답글 달기
//   node reviews.mjs                    → 두 스토어 리뷰와 답글 여부(읽기만)
//   node reviews.mjs reply asc <리뷰 ID> "<답글>"
//   node reviews.mjs reply play <리뷰 ID> "<답글>"
// App Store 답글은 앱에 보이기까지 시간이 걸린다(심사 뒤). Play 답글은 350자까지.
import { asc, play, APP_ID } from "./stores.mjs";

async function ascReviews() {
  const out = [];
  let path = `/v1/apps/${APP_ID}/customerReviews?sort=-createdDate&limit=200&include=response&fields[customerReviewResponses]=responseBody,lastModifiedDate,state`;
  while (path) {
    const r = await asc("GET", path);
    const resp = new Map((r.included ?? []).filter((x) => x.type === "customerReviewResponses").map((x) => [x.id, x.attributes]));
    for (const d of r.data) {
      const rid = d.relationships?.response?.data?.id;
      out.push({ store: "asc", id: d.id, rating: d.attributes.rating, title: d.attributes.title, body: d.attributes.body, who: d.attributes.reviewerNickname, at: d.attributes.createdDate, territory: d.attributes.territory, reply: rid ? resp.get(rid) : null, replyId: rid ?? null });
    }
    path = r.links?.next ? r.links.next.replace("https://api.appstoreconnect.apple.com", "") : null;
  }
  return out;
}

async function playReviews() {
  // Play API는 최근 7일 안에 쓰거나 고친 리뷰만 준다
  const out = [];
  let token = "";
  do {
    const r = await play("GET", `/reviews?maxResults=100&translationLanguage=ko${token ? `&token=${token}` : ""}`);
    for (const rv of r.reviews ?? []) {
      const u = rv.comments?.find((c) => c.userComment)?.userComment;
      const d = rv.comments?.find((c) => c.developerComment)?.developerComment;
      out.push({ store: "play", id: rv.reviewId, rating: u?.starRating, body: u?.text?.trim(), who: rv.authorName, at: u?.lastModified?.seconds ? new Date(u.lastModified.seconds * 1000).toISOString() : null, version: u?.appVersionName, device: u?.deviceMetadata?.productName, reply: d ? { responseBody: d.text, lastModifiedDate: new Date(d.lastModified.seconds * 1000).toISOString() } : null });
    }
    token = r.tokenPagination?.nextPageToken ?? "";
  } while (token);
  return out;
}

const [cmd, store, id, text] = process.argv.slice(2);
if (cmd === "replace" && store === "asc") {
  // App Store 답글은 고칠 수 없어서, 그 리뷰의 지금 답글을 지우고 새로 단다(Play는 reply가 덮어쓴다)
  if (!text) throw new Error("답글이 비었어요");
  const cur = await asc("GET", `/v1/customerReviews/${id}/response`).catch(() => null);
  if (cur?.data?.id) {
    await asc("DELETE", `/v1/customerReviewResponses/${cur.data.id}`);
    console.log("옛 답글 지움", cur.data.id);
  }
  const r = await asc("POST", "/v1/customerReviewResponses", { data: { type: "customerReviewResponses", attributes: { responseBody: text }, relationships: { review: { data: { type: "customerReviews", id } } } } });
  console.log("App Store 답글", r.data.id, r.data.attributes.state);
} else if (cmd === "reply") {
  if (!text) throw new Error("답글이 비었어요");
  if (store === "asc") {
    const r = await asc("POST", "/v1/customerReviewResponses", { data: { type: "customerReviewResponses", attributes: { responseBody: text }, relationships: { review: { data: { type: "customerReviews", id } } } } });
    console.log("App Store 답글", r.data.id, r.data.attributes.state);
  } else if (store === "play") {
    if (text.length > 350) throw new Error(`Play 답글은 350자까지(지금 ${text.length}자)`);
    const r = await play("POST", `/reviews/${id}:reply`, { replyText: text });
    console.log("Play 답글", JSON.stringify(r.result));
  } else throw new Error("asc 또는 play");
} else {
  const res = await Promise.allSettled([ascReviews(), playReviews()]);
  for (const [i, s] of res.entries()) {
    const name = i === 0 ? "App Store" : "Google Play";
    if (s.status === "rejected") { console.log(`## ${name}: 실패 ${s.reason.message}`); continue; }
    console.log(`## ${name} ${s.value.length}개`);
    for (const v of s.value) console.log(JSON.stringify(v));
  }
}
