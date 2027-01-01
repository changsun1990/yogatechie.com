import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, setDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import { adSourceForSignup, timeZoneForSignup } from "../lib/adSource";
import { leaveAnalytics } from "../lib/analytics";
import { poseUse, type PoseUse } from "../lib/poseSuggestions";
import {
  arrangeTemplates, initialProfileData, parseBilling, parsePose, parsePost, parseProfile, parseSequence, parseSharedSequence, parseTemplate,
  DEFAULT_GROUP, type Billing, type Pose, type Post, type Sequence, type SequenceTemplate, type SharedSequence, type UserProfile,
} from "../lib/models";
import { useAuth } from "./auth";

interface DataState {
  poses: Pose[];
  posesById: Map<string, Pose>;
  posesLoaded: boolean;
  /** YogaGeek's ready-made sequences, for anyone: the published ones, and for admins the ones still in review too */
  templates: SequenceTemplate[];
  templatesLoaded: boolean;
  /** How templates and the user's sequences use each pose, for suggesting poses and showing the popular ones */
  poseUse: PoseUse;
  profile: UserProfile | null;
  sequences: Sequence[];
  /** Groups the user made, plus any group a sequence is in */
  groups: string[];
  sequencesLoaded: boolean;
  sharedSequences: SharedSequence[];
  posts: Post[];
  billing: Billing;
  billingLoaded: boolean;
  isPremium: boolean;
}

const DataContext = createContext<DataState | null>(null);

/** Everything the user's screens show, kept live from Firestore like the app's listeners; guests get the pose library */
export function DataProvider({ children }: { children: ReactNode }) {
  const { user, displayName, isAdmin } = useAuth();
  const uid = user?.uid;

  const [poses, setPoses] = useState<Pose[]>([]);
  const [posesLoaded, setPosesLoaded] = useState(false);
  const [allTemplates, setTemplates] = useState<SequenceTemplate[]>([]);
  const [templatesLoaded, setTemplatesLoaded] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [savedGroups, setSavedGroups] = useState<string[]>([]);
  const [sequencesLoaded, setSequencesLoaded] = useState(false);
  const [sharedSequences, setSharedSequences] = useState<SharedSequence[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [billing, setBilling] = useState<Billing>(parseBilling(undefined));
  const [billingLoaded, setBillingLoaded] = useState(false);

  // The pose library changes rarely, so it's read once per visit
  useEffect(() => {
    getDocs(collection(db, "new_poses"))
      .then((snapshot) => {
        const loaded = snapshot.docs.flatMap((d) => parsePose(d.id, d.data()) ?? []);
        setPoses(loaded.sort((a, b) => a.nameEnglish.localeCompare(b.nameEnglish)));
      })
      .catch((error) => console.error("[YogaGeek] Loading poses failed", error))
      .finally(() => setPosesLoaded(true));
  }, []);

  // YogaGeek's templates, kept live so an admin's changes show up at once
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, "sequence_templates"), orderBy("order")),
        (snapshot) => {
          setTemplates(snapshot.docs.flatMap((d) => parseTemplate(d.id, d.data()) ?? []));
          setTemplatesLoaded(true);
        },
        (error) => {
          console.error("[YogaGeek] Loading templates failed", error);
          setTemplatesLoaded(true);
        },
      ),
    [],
  );
  const templates = useMemo(() => arrangeTemplates(allTemplates.filter((t) => t.published || isAdmin)), [allTemplates, isAdmin]);
  // From every template, those in review too, so everyone gets the same suggestions
  const use = useMemo(() => poseUse(allTemplates, sequences), [allTemplates, sequences]);

  useEffect(() => {
    if (!uid) return;
    const listeners = [
      onSnapshot(doc(db, "users", uid), (snapshot) => {
        if (snapshot.exists()) {
          setProfile(parseProfile(snapshot.data()));
        } else if (!snapshot.metadata.fromCache) {
          // First sign-in (only once the server confirms there's no profile, so a real one is never overwritten),
          // with the ad that brought them, if one did, and their time zone
          const signupSource = adSourceForSignup();
          const signupTimeZone = timeZoneForSignup();
          const data = {
            ...initialProfileData(displayName || "Yoga Practitioner"),
            ...(signupSource && { signupSource }),
            ...(signupTimeZone && { signupTimeZone }),
          };
          setDoc(doc(db, "users", uid), data, { merge: true })
            .catch((error) => console.error("[YogaGeek] Saving the new profile failed", error));
        }
      }, (error) => console.error("[YogaGeek] Profile listener failed", error)),

      onSnapshot(query(collection(db, "user_sequences"), where("userId", "==", uid), orderBy("updatedAt", "desc")), (snapshot) => {
        setSequences(snapshot.docs.flatMap((d) => parseSequence(d.id, d.data()) ?? []));
        setSequencesLoaded(true);
      }, (error) => {
        console.error("[YogaGeek] Sequences listener failed", error);
        setSequencesLoaded(true);
      }),

      onSnapshot(query(collection(db, "user_groups"), where("userId", "==", uid), orderBy("name")), (snapshot) => {
        setSavedGroups(snapshot.docs.flatMap((d) => (typeof d.data().name === "string" ? [d.data().name as string] : [])));
      }, (error) => console.error("[YogaGeek] Groups listener failed", error)),

      onSnapshot(query(collection(db, "shared_sequences"), orderBy("sharedAt", "desc"), limit(50)), (snapshot) => {
        setSharedSequences(snapshot.docs.flatMap((d) => parseSharedSequence(d.id, d.data()) ?? []));
      }, (error) => console.error("[YogaGeek] Community sequences listener failed", error)),

      onSnapshot(query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(50)), (snapshot) => {
        setPosts(snapshot.docs.flatMap((d) => parsePost(d.id, d.data()) ?? []));
      }, (error) => console.error("[YogaGeek] Discussions listener failed", error)),

      // Written by the server from Stripe; a subscription bought in the iPhone app shows up here too once synced
      onSnapshot(doc(db, "billing", uid), (snapshot) => {
        setBilling(parseBilling(snapshot.data()));
        setBillingLoaded(true);
      }, (error) => {
        console.error("[YogaGeek] Subscription listener failed", error);
        setBillingLoaded(true);
      }),
    ];
    return () => listeners.forEach((stop) => stop());
    // Restarts only for a different account; the name is only needed the first time the profile is created
  }, [uid]);

  // Admins and beta testers aren't counted in Google Analytics
  useEffect(() => {
    if (isAdmin || billing.beta) leaveAnalytics();
  }, [isAdmin, billing.beta]);

  const value = useMemo<DataState>(() => {
    const groups = [...new Set([...savedGroups, ...sequences.map((s) => s.group || DEFAULT_GROUP)])].sort((a, b) => a.localeCompare(b));
    return {
      poses,
      posesById: new Map(poses.map((p) => [p.id, p])),
      posesLoaded,
      templates,
      templatesLoaded,
      poseUse: use,
      profile,
      sequences,
      groups,
      // Guests have nothing more to wait for
      sequencesLoaded: sequencesLoaded || !uid,
      sharedSequences,
      posts,
      billing,
      billingLoaded: billingLoaded || !uid,
      isPremium: billing.premium,
    };
  }, [uid, poses, posesLoaded, templates, templatesLoaded, use, profile, sequences, savedGroups, sequencesLoaded, sharedSequences, posts, billing, billingLoaded]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataState {
  const context = useContext(DataContext);
  if (!context) throw new Error("useData needs a DataProvider");
  return context;
}
