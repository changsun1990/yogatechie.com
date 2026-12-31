// Writes, matching what the iPhone app's services write so both apps stay in step
import {
  arrayRemove, arrayUnion, collection, deleteDoc, doc, getDocs, increment, onSnapshot, orderBy, query,
  serverTimestamp, setDoc, updateDoc, where, writeBatch, type DocumentData,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../firebase";
import { commentTree, encodePoseEntry, encodeSequenceMap, parseComment, type Comment, type Sequence, type SequenceTemplate } from "../lib/models";

// MARK: - Sequences

export async function saveSequence(uid: string, sequence: Sequence, isNew: boolean) {
  const data: DocumentData = { ...encodeSequenceMap(sequence), userId: uid };
  if (!isNew) data.updatedAt = serverTimestamp();
  await setDoc(doc(db, "user_sequences", sequence.id), data);
}

export const deleteSequence = (sequenceId: string) => deleteDoc(doc(db, "user_sequences", sequenceId));

// MARK: - YogaGeek's templates (admins only)

/** Saves a new or changed template for everyone; marked as changed in the app, so seed_templates.py leaves it be */
export async function saveLibraryTemplate(uid: string, template: SequenceTemplate) {
  await setDoc(doc(db, "sequence_templates", template.id), {
    name: template.name,
    description: template.description,
    goal: template.goal,
    minutes: template.minutes,
    level: template.level,
    order: template.order,
    published: template.published,
    sections: template.sections.map((s) => ({
      name: s.name,
      seconds: s.seconds,
      poses: s.poses.map(encodePoseEntry),
      ...(s.sectionDuration !== undefined ? { sectionDuration: s.sectionDuration } : {}),
      ...(s.repetitions ? { repetitions: s.repetitions } : {}),
      ...(s.switchSides ? { switchSides: true } : {}),
    })),
    editedInApp: true,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

/** Takes the template off the Templates page for everyone; it's hidden rather than removed, as in the app */
export const deleteLibraryTemplate = (uid: string, templateId: string) =>
  updateDoc(doc(db, "sequence_templates", templateId), { hidden: true, updatedBy: uid, updatedAt: serverTimestamp() });

export async function addGroup(uid: string, name: string) {
  await setDoc(doc(collection(db, "user_groups")), { userId: uid, name, createdAt: serverTimestamp() });
}

/** Deletes the group and every sequence in it, as the app does */
export async function deleteGroup(uid: string, name: string) {
  const batch = writeBatch(db);
  const [sequences, groups] = await Promise.all([
    getDocs(query(collection(db, "user_sequences"), where("userId", "==", uid), where("group", "==", name))),
    getDocs(query(collection(db, "user_groups"), where("userId", "==", uid), where("name", "==", name))),
  ]);
  [...sequences.docs, ...groups.docs].forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

// MARK: - Community sequences

export async function shareSequence(uid: string, authorName: string, sequence: Sequence, description: string) {
  const shared = description.trim() ? { ...sequence, description: description.trim() } : sequence;
  const ref = doc(collection(db, "shared_sequences"));
  await setDoc(ref, {
    sequence: encodeSequenceMap(shared),
    authorId: uid,
    authorName,
    sharedAt: serverTimestamp(),
    likesCount: 0,
    savesCount: 0,
    commentsCount: 0,
  });
  return ref.id;
}

/** Likes and saves move a counter on the sequence and a list on the profile together */
export async function toggleSequenceReaction(uid: string, sequenceId: string, kind: "like" | "save", on: boolean) {
  const counter = kind === "like" ? "likesCount" : "savesCount";
  const list = kind === "like" ? "likedSequenceIds" : "savedSequenceIds";
  await Promise.all([
    updateDoc(doc(db, "shared_sequences", sequenceId), { [counter]: increment(on ? 1 : -1) }),
    // Merged in, so this works even before the profile exists
    setDoc(doc(db, "users", uid), { [list]: on ? arrayUnion(sequenceId) : arrayRemove(sequenceId) }, { merge: true }),
  ]);
}

export async function addComment(uid: string, authorName: string, sequenceId: string, content: string, parentCommentId?: string) {
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "shared_sequences", sequenceId, "comments")), {
    authorId: uid,
    authorName,
    content,
    createdAt: serverTimestamp(),
    ...(parentCommentId ? { parentCommentId } : {}),
  });
  batch.update(doc(db, "shared_sequences", sequenceId), { commentsCount: increment(1) });
  batch.set(doc(db, "users", uid), { commentedSequenceIds: arrayUnion(sequenceId) }, { merge: true });
  await batch.commit();
}

export function listenToComments(sequenceId: string, onChange: (comments: Comment[]) => void) {
  return onSnapshot(query(collection(db, "shared_sequences", sequenceId, "comments"), orderBy("createdAt", "desc")), (snapshot) => {
    onChange(commentTree(snapshot.docs.flatMap((d) => parseComment(d.id, d.data()) ?? [])));
  }, (error) => console.error("[YogaGeek] Comments listener failed", error));
}

// MARK: - Discussions

export async function createPost(uid: string, authorName: string, title: string, content: string) {
  const ref = doc(collection(db, "posts"));
  await setDoc(ref, { authorId: uid, authorName, title, content, createdAt: serverTimestamp(), likesCount: 0, repliesCount: 0 });
  return ref.id;
}

export async function togglePostLike(uid: string, postId: string, on: boolean) {
  await Promise.all([
    updateDoc(doc(db, "posts", postId), { likesCount: increment(on ? 1 : -1) }),
    setDoc(doc(db, "users", uid), { likedPostIds: on ? arrayUnion(postId) : arrayRemove(postId) }, { merge: true }),
  ]);
}

export async function addReply(uid: string, authorName: string, postId: string, content: string) {
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "posts", postId, "replies")), { authorId: uid, authorName, content, createdAt: serverTimestamp() });
  batch.update(doc(db, "posts", postId), { repliesCount: increment(1) });
  batch.set(doc(db, "users", uid), { commentedPostIds: arrayUnion(postId) }, { merge: true });
  await batch.commit();
}

export function listenToReplies(postId: string, onChange: (replies: Comment[]) => void) {
  return onSnapshot(query(collection(db, "posts", postId, "replies"), orderBy("createdAt", "asc")), (snapshot) => {
    onChange(snapshot.docs.flatMap((d) => parseComment(d.id, d.data()) ?? []));
  }, (error) => console.error("[YogaGeek] Replies listener failed", error));
}

// MARK: - Profile

/** Only the fields that changed, so lists like likes are never overwritten */
export async function updateProfileFields(uid: string, fields: DocumentData) {
  await updateDoc(doc(db, "users", uid), { ...fields, updatedAt: serverTimestamp() });
}

export async function addPracticeMinutes(uid: string, minutes: number) {
  if (minutes > 0) await setDoc(doc(db, "users", uid), { totalPracticeMinutes: increment(minutes) }, { merge: true });
}

// MARK: - Subscription

/**
 * Stripe Checkout for Premium, with the free month when the account hasn't had one; returns where to go.
 * Afterwards Stripe sends the user back to the Premium page, which continues to `next`
 */
export async function startCheckout(next?: string): Promise<string> {
  const { data } = await httpsCallable<{ returnUrl: string; next?: string }, { url: string }>(functions, "createCheckoutSession")({
    returnUrl: `${location.origin}${location.pathname}`,
    ...(next ? { next } : {}),
  });
  return data.url;
}

/** Turns on free Premium with a beta tester's code; Premium then arrives through the billing listener */
export async function redeemBetaCode(code: string) {
  await httpsCallable<{ code: string }, { beta: boolean }>(functions, "redeemBetaCode")({ code });
}

/** Stripe's page for changing the card, seeing invoices or cancelling */
export async function openBillingPortal(): Promise<string> {
  const { data } = await httpsCallable<{ returnUrl: string }, { url: string }>(functions, "createBillingPortalSession")({
    returnUrl: `${location.origin}${location.pathname}#/profile`,
  });
  return data.url;
}

// MARK: - Practice voice

/** The iPhone app showing this page, which is signed in where the page isn't (pages/WatchPage.tsx) */
interface InTheApp {
  webkit?: { messageHandlers?: { yogageekVoice?: { postMessage(message: { texts: string[] }): Promise<(string | null)[]> } } };
}

/** Download links for natural-voice recordings of each phrase (null where one couldn't be made) */
export async function recordingURLs(texts: string[]): Promise<(string | null)[]> {
  const app = (window as InTheApp).webkit?.messageHandlers?.yogageekVoice;
  if (app) return app.postMessage({ texts });
  const { data } = await httpsCallable<{ texts: string[] }, { urls: (string | null)[] }>(functions, "synthesizeSpeech", { timeout: 60_000 })({ texts });
  return data.urls;
}

// MARK: - Practice music

/** A developer token that lets this site play Apple Music (made by the appleMusicToken function) */
export async function appleMusicDeveloperToken(): Promise<string> {
  const { data } = await httpsCallable<void, { token: string; expires: number }>(functions, "appleMusicToken")();
  return data.token;
}
