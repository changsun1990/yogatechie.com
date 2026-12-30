import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useData } from "../../data/store";
import { sequenceForPose, sequenceForQuery, sequenceLengths } from "../../lib/searchSequence";

/**
 * The sequence made from YogaGeek's templates for the search in the address (?q=easy%20core&minutes=15), or with a
 * pose (?pose=warrior-ii), on its page and in practice; `ready` once poses and templates have loaded
 */
export function useSearchSequence(enabled: boolean) {
  const [params] = useSearchParams();
  const { poses, posesById, posesLoaded, templates, templatesLoaded } = useData();
  const query = (params.get("q") ?? "").trim();
  const pose = posesById.get(params.get("pose") ?? "");
  // Unless a length was chosen, as long as the template that fits best, 5 to 20 minutes
  const asked = Number(params.get("minutes")) || undefined;
  const ready = !enabled || (posesLoaded && templatesLoaded);
  const make = useMemo(
    () => (minutes?: number) => !enabled || !ready ? undefined
      : pose ? sequenceForPose(pose, templates, minutes)
      : query ? sequenceForQuery(query, poses, templates, minutes)
      : undefined,
    [enabled, ready, pose, query, poses, templates],
  );
  const template = useMemo(() => make(asked), [make, asked]);
  const lengths = useMemo(() => (template ? sequenceLengths(make) : []), [template, make]);
  const address = (minutes?: number) => {
    const made: Record<string, string> = pose ? { pose: pose.id } : { q: query };
    return `?${new URLSearchParams(minutes ? { ...made, minutes: String(minutes) } : made)}`;
  };
  return { ready, query, pose, asked, template, lengths, address };
}
