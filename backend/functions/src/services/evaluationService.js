"use strict";

/**
 * Evaluation persistence.
 *
 * Guarantees:
 *  - Idempotent: a repeated `Idempotency-Key` returns the original response
 *    without writing a second evaluation.
 *  - Identity-free: the stored document contains NO student identity. When an
 *    authenticated uid is present it is only used to compute a one-way receipt
 *    for duplicate prevention across devices.
 *  - Durable before acknowledgement: the evaluation and its idempotency alias
 *    are committed in a single transaction, so the client's `synced` flag is
 *    only set after the server has durably accepted the record.
 */

const { FieldValue } = require("firebase-admin/firestore");
const { db } = require("../firebase");
const { receiptHash, toDocumentId } = require("./ids");
const { semesterForDate } = require("./semester");
const { warmSemesters } = require("./semesterStore");

/**
 * @param {object} params
 * @param {object} params.value           Validated evaluation payload.
 * @param {object} params.course          Canonical course record (server-resolved).
 * @param {string|null} params.idempotencyKey
 * @param {string|null} params.uid        Authenticated uid, or null.
 */
async function submitEvaluation({ value, course, idempotencyKey, uid }) {
  await warmSemesters();
  const evaluationRef = db.collection("evaluations").doc();
  const courseRef = db.collection("courses").doc(course.id);
  const keyId = idempotencyKey ? toDocumentId(idempotencyKey) : null;
  const idempotencyRef = keyId ? db.collection("idempotency_keys").doc(keyId) : null;
  const receipt = uid ? receiptHash(uid, course.id, value.date, value.type) : null;
  const receiptRef = receipt ? db.collection("receipts").doc(receipt) : null;

  const createdAt = FieldValue.serverTimestamp();

  const evaluation = {
    id: evaluationRef.id,
    clientId: value.id || null, // local-<uuid>; not an identity, kept for tracing
    type: value.type,
    courseId: course.id,
    course: course.name,
    courseCode: course.code,
    lecturer: course.lecturer,
    level: course.level,
    department: course.department || null,
    faculty: course.faculty || null,
    date: value.date,
    semester: semesterForDate(value.date),
    rating: value.rating,
    answers: value.answers,
    tags: value.tags,
    suggestion: value.suggestion,
    createdAt,
    source: "api"
  };

  return db.runTransaction(async (transaction) => {
    if (idempotencyRef) {
      const existingKey = await transaction.get(idempotencyRef);
      if (existingKey.exists) {
        const stored = existingKey.data() || {};
        return { ...(stored.response || {}), duplicate: true };
      }
    }

    if (receiptRef) {
      const existingReceipt = await transaction.get(receiptRef);
      if (existingReceipt.exists) {
        const response = {
          accepted: true,
          demo: false,
          id: existingReceipt.get("evaluationId"),
          duplicate: true
        };
        if (idempotencyRef) {
          transaction.set(idempotencyRef, {
            key: idempotencyKey,
            evaluationId: response.id,
            response,
            createdAt
          });
        }
        return response;
      }
    }

    const courseSnapshot = await transaction.get(courseRef);

    transaction.set(evaluationRef, evaluation);

    if (courseSnapshot.exists) {
      transaction.update(courseRef, {
        reviews: FieldValue.increment(1),
        ratingSum: FieldValue.increment(value.rating),
        updatedAt: createdAt
      });
    }

    if (idempotencyRef) {
      transaction.set(idempotencyRef, {
        key: idempotencyKey,
        evaluationId: evaluationRef.id,
        response: { accepted: true, demo: false, id: evaluationRef.id },
        createdAt
      });
    }

    if (receiptRef) {
      transaction.set(receiptRef, {
        evaluationId: evaluationRef.id,
        courseId: course.id,
        date: value.date,
        type: value.type,
        createdAt
      });
    }

    return { accepted: true, demo: false, id: evaluationRef.id, duplicate: false };
  });
}

/** Anonymised rows for the admin details table. */
async function listEvaluations({ semesterRange, type, level, search, limit = 500 } = {}) {
  let query = db.collection("evaluations");
  if (semesterRange) {
    query = query.where("date", ">=", semesterRange.start).where("date", "<=", semesterRange.end);
  }
  if (type) query = query.where("type", "==", type);
  if (level) query = query.where("level", "==", Number(level));
  query = query.orderBy("date", "desc").limit(Math.min(Number(limit) || 500, 2000));

  const snapshot = await query.get();
  return snapshot.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      type: data.type,
      courseId: data.courseId,
      course: data.course,
      courseCode: data.courseCode,
      lecturer: data.lecturer,
      level: data.level,
      department: data.department,
      date: data.date,
      semester: data.semester,
      rating: data.rating,
      tags: data.tags || [],
      suggestion: data.suggestion || ""
    };
  }).filter((row) => {
    if (!search) return true;
    const haystack = `${row.course} ${row.courseCode} ${row.lecturer}`.toLowerCase();
    return haystack.includes(String(search).toLowerCase());
  });
}

module.exports = { submitEvaluation, listEvaluations };
