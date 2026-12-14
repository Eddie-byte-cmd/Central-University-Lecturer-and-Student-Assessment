"use strict";

/**
 * Weekly feedback digest.
 *
 * Aggregates the current month's evaluations server-side and emails a summary
 * to the faculty office, including the courses that need attention. The
 * rendering is a pure function so it can be unit-tested without SMTP.
 */

const { db } = require("../firebase");
const { sendMessage, escapeHtml, isConfigured } = require("./emailService");
const { DIGEST_RECIPIENTS, ANALYTICS_SCAN_LIMIT, SCHOOL_NAME } = require("../config");

/** Reads recent evaluations and rolls up this month's KPIs plus flagged courses. */
async function collectDigestData() {
  const snapshot = await db.collection("evaluations").orderBy("date", "desc").limit(ANALYTICS_SCAN_LIMIT).get();
  const reviews = snapshot.docs.map((doc) => doc.data());

  const now = new Date();
  const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const thisMonth = reviews.filter((review) => String(review.date || "").slice(0, 7) === monthKey);
  const ratings = thisMonth.map((review) => Number(review.rating)).filter((value) => value > 0);

  const flagged = reviews
    .filter((review) => Number(review.rating) < 2.5)
    .sort((a, b) => Number(a.rating) - Number(b.rating))
    .slice(0, 5)
    .map((review) => ({
      courseCode: review.courseCode || "",
      course: review.course || "",
      lecturer: review.lecturer || "",
      level: review.level || 0,
      rating: Number(review.rating) || 0
    }));

  return {
    monthKey,
    total: thisMonth.length,
    student: thisMonth.filter((review) => review.type === "student").length,
    lecturer: thisMonth.filter((review) => review.type === "lecturer").length,
    average: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : 0,
    needsAttention: reviews.filter((review) => Number(review.rating) < 2.5).length,
    flagged
  };
}

/**
 * Builds the weekly digest message.
 * @param {{data: object, when?: Date}} input
 * @returns {{subject:string, text:string, html:string}}
 */
function renderDigestEmail(input) {
  const data = input.data || {};
  const when = (input.when instanceof Date ? input.when : new Date()).toUTCString();
  const subject = `Weekly feedback digest · ${data.monthKey || ""}`.trim();

  const flagLines = data.flagged && data.flagged.length
    ? data.flagged.map((row) => `  - ${row.courseCode} ${row.course} (${row.lecturer}) · ★ ${row.rating.toFixed(1)}`)
    : ["  None — no course is below 2.5 this month."];

  const text = [
    "Central University · Lecture Evaluation",
    `Weekly digest for ${data.monthKey || ""}`,
    "",
    `Reviews this month:   ${data.total || 0} (${data.student || 0} student, ${data.lecturer || 0} lecturer)`,
    `Average rating:       ${data.average || 0} / 5`,
    `Needs attention:      ${data.needsAttention || 0} below 2.5`,
    "",
    "Courses needing attention:",
    ...flagLines,
    "",
    `Generated ${when}`,
    `— ${SCHOOL_NAME}`
  ].join("\n");

  const flagRows = (data.flagged || []).length
    ? data.flagged
        .map(
          (row) =>
            `<tr><td style="padding:8px 12px;border-bottom:1px solid #e3e7ec;">${escapeHtml(row.courseCode)} ${escapeHtml(row.course)}<br><small style="color:#9aa5b1;">${escapeHtml(row.lecturer)} · Level ${escapeHtml(row.level)}</small></td><td style="padding:8px 12px;border-bottom:1px solid #e3e7ec;text-align:right;font-weight:700;color:#c81e2b;">★ ${row.rating.toFixed(1)}</td></tr>`
        )
        .join("")
    : `<tr><td colspan="2" style="padding:12px;color:#52606d;">No course is below 2.5 this month.</td></tr>`;

  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2933;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.08);">
      <tr><td style="background:#0b2e59;padding:20px 28px;color:#ffffff;">
        <div style="font-size:12px;letter-spacing:2px;opacity:.85;">CENTRAL UNIVERSITY</div>
        <div style="font-size:18px;font-weight:700;margin-top:4px;">Weekly feedback digest</div>
      </td></tr>
      <tr><td style="padding:28px;">
        <h1 style="margin:0 0 4px;font-size:20px;">${escapeHtml(data.monthKey || "")}</h1>
        <p style="margin:0 0 16px;color:#52606d;line-height:1.55;">A summary of the feedback captured this month.</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:14px;border:1px solid #e3e7ec;border-radius:8px;">
          <tr><td style="padding:10px 14px;color:#52606d;border-bottom:1px solid #e3e7ec;">Reviews this month</td><td style="padding:10px 14px;text-align:right;font-weight:600;">${data.total || 0}</td></tr>
          <tr><td style="padding:10px 14px;color:#52606d;border-bottom:1px solid #e3e7ec;">Average rating</td><td style="padding:10px 14px;text-align:right;font-weight:600;">${data.average || 0} / 5</td></tr>
          <tr><td style="padding:10px 14px;color:#52606d;">Needs attention</td><td style="padding:10px 14px;text-align:right;font-weight:600;color:#c81e2b;">${data.needsAttention || 0}</td></tr>
        </table>
        <h2 style="margin:22px 0 8px;font-size:15px;">Courses needing attention</h2>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:14px;border:1px solid #e3e7ec;border-radius:8px;">${flagRows}</table>
        <p style="margin:18px 0 0;color:#9aa5b1;font-size:12px;">Generated ${escapeHtml(when)}</p>
      </td></tr>
      <tr><td style="padding:16px 28px;background:#f4f5f7;color:#9aa5b1;font-size:12px;">${escapeHtml(SCHOOL_NAME)} · Central University</td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  return { subject, text, html };
}

/** Collects, renders and sends the digest to the configured recipients. */
async function sendWeeklyDigest() {
  if (!DIGEST_RECIPIENTS.length) return { sent: false, reason: "no-recipients" };
  if (!isConfigured()) return { sent: false, reason: "not-configured" };

  const data = await collectDigestData();
  const message = renderDigestEmail({ data });
  const results = await Promise.all(DIGEST_RECIPIENTS.map((to) => sendMessage({ to, ...message })));
  return { sent: results.some((result) => result.sent), recipients: DIGEST_RECIPIENTS.length, data };
}

module.exports = { collectDigestData, renderDigestEmail, sendWeeklyDigest };
