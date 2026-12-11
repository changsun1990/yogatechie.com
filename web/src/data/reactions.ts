import { useState } from "react";
import { useToast } from "../components/ui";
import { toggleSequenceReaction, togglePostLike } from "./api";
import { useUser } from "./auth";
import { useData } from "./store";

/** Likes and saves, shown right away and kept in step with the profile once Firestore confirms */
export function useReactions() {
  const user = useUser();
  const { profile } = useData();
  const toast = useToast();
  const [pending, setPending] = useState<Record<string, boolean>>({});

  const lists = {
    like: profile?.likedSequenceIds ?? [],
    save: profile?.savedSequenceIds ?? [],
    post: profile?.likedPostIds ?? [],
  };
  const isOn = (kind: keyof typeof lists, id: string) => pending[`${kind}:${id}`] ?? lists[kind].includes(id);

  function toggle(kind: keyof typeof lists, id: string) {
    const key = `${kind}:${id}`;
    const on = !isOn(kind, id);
    setPending((current) => ({ ...current, [key]: on }));
    const write = kind === "post" ? togglePostLike(user.uid, id, on) : toggleSequenceReaction(user.uid, id, kind, on);
    write
      .catch(() => {
        toast.show("Couldn't save that. Check your connection and try again.", "error");
        setPending((current) => ({ ...current, [key]: !on }));
      })
      .finally(() => setTimeout(() => setPending(({ [key]: _, ...rest }) => rest), 1500));
  }

  return {
    liked: (id: string) => isOn("like", id),
    saved: (id: string) => isOn("save", id),
    postLiked: (id: string) => isOn("post", id),
    toggleLike: (id: string) => toggle("like", id),
    toggleSave: (id: string) => toggle("save", id),
    togglePostLike: (id: string) => toggle("post", id),
  };
}
