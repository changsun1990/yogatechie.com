import LiveFlow from "./live/LiveFlow";
import type { FlowSource } from "./live/flow";
import type { Pose } from "../../lib/models";
import { Modal } from "../ui";

/** The 3D teacher going through a template or a sequence. Loaded only when someone watches, as it brings in three.js */
export default function WatchFlow({ source, posesById, onClose }: { source: FlowSource; posesById: Map<string, Pose>; onClose: () => void }) {
  return (
    <Modal title={source.name} onClose={onClose} wide>
      <LiveFlow source={source} posesById={posesById} />
    </Modal>
  );
}
