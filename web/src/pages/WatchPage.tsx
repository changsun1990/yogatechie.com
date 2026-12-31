import { lazy, Suspense, useState } from "react";
import { canWatch } from "../components/flow/watchable";
import { Spinner } from "../components/ui";
import { useData } from "../data/store";
import { parseSections } from "../lib/models";
import type { FlowSource } from "../components/flow/live/flow";

const LiveFlow = lazy(() => import("../components/flow/live/LiveFlow"));

/** What the iPhone app puts on the page before it opens: a template or sequence, in the same fields as in Firestore */
interface FromTheApp {
  yogageekFlow?: { id?: unknown; name?: unknown; sections?: unknown };
}

/**
 * The 3D demo on its own, for the iPhone app to show a template or sequence with. The app hands over what to play as
 * the page opens and says the voice's lines for it (api.ts recordingURLs), as the page isn't signed in
 */
export function WatchPage() {
  const { posesById, posesLoaded } = useData();
  const [source] = useState<FlowSource | null>(() => {
    const flow = (window as FromTheApp).yogageekFlow;
    if (!flow) return null;
    return { id: typeof flow.id === "string" ? flow.id : "flow", name: typeof flow.name === "string" ? flow.name : "", sections: parseSections(flow.sections) };
  });

  return (
    <div className="watch-page">
      {!source ? (
        <p className="muted">Open a template or sequence in the YogaGeek app to watch it.</p>
      ) : !posesLoaded ? (
        <Spinner />
      ) : !canWatch(source.sections) ? (
        <p className="muted">The demo can't show this sequence yet.</p>
      ) : (
        <Suspense fallback={<Spinner />}>
          <LiveFlow source={source} posesById={posesById} />
        </Suspense>
      )}
    </div>
  );
}
