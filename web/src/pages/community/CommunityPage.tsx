import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { createPost } from "../../data/api";
import { useAuth, useUser } from "../../data/auth";
import { useReactions } from "../../data/reactions";
import { useData } from "../../data/store";
import { PageHeader } from "../../components/Layout";
import { PostRow, SharedSequenceCard } from "../../components/cards";
import { Icon } from "../../components/Icon";
import { PremiumBadge, usePremium } from "../../components/premium";
import { EmptyState, Modal, Segmented, Spinner, useToast } from "../../components/ui";
import { track } from "../../lib/analytics";
import { ShareSequenceDialog } from "../sequences/ShareSequenceDialog";
import type { Sequence } from "../../lib/models";

type Tab = "sequences" | "discussions";

export function CommunityPage() {
  const { sharedSequences, posts, sequences } = useData();
  const { isPremium, trialAvailable, requirePremium, canOpenShared, openShared } = usePremium();
  const reactions = useReactions();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "discussions" ? "discussions" : "sequences";
  const [posting, setPosting] = useState(false);
  const [choosingShare, setChoosingShare] = useState(false);
  const [sharing, setSharing] = useState<Sequence | null>(null);
  const mine = sequences.filter((s) => !s.isTemplate && s.sections.some((x) => x.poses.length));

  return (
    <div className="page">
      <PageHeader
        title="Community"
        subtitle="Sequences and conversations from yogis everywhere"
        actions={
          tab === "sequences" ? (
            <button className="btn btn-primary" onClick={() => requirePremium(() => setChoosingShare(true), "/community")}><Icon name="share" />Share a Sequence</button>
          ) : (
            <button className="btn btn-primary" onClick={() => setPosting(true)}><Icon name="plus" />Start a Discussion</button>
          )
        }
      />

      <Segmented<Tab>
        value={tab}
        onChange={(value) => setParams(value === "sequences" ? {} : { tab: value }, { replace: true })}
        options={[{ value: "sequences", label: `Sequences (${sharedSequences.length})` }, { value: "discussions", label: `Discussions (${posts.length})` }]}
      />

      {tab === "sequences" ? (
        <>
          {!isPremium && (
            <p className="locked-note"><PremiumBadge /> Opening, practicing, liking and saving community sequences is part of Premium{trialAvailable ? " — your first month is on us." : "."}</p>
          )}
          {sharedSequences.length === 0 ? (
            <EmptyState icon="community" title="No shared sequences yet">Be the first to share a sequence with the community!</EmptyState>
          ) : (
            <div className="sequence-grid">
              {sharedSequences.map((shared) => (
                <SharedSequenceCard
                  key={shared.id}
                  shared={shared}
                  locked={!canOpenShared(shared.id)}
                  onOpen={() => openShared(shared.id)}
                  liked={reactions.liked(shared.id)}
                  saved={reactions.saved(shared.id)}
                  onLike={() => requirePremium(() => reactions.toggleLike(shared.id))}
                  onSave={() => requirePremium(() => reactions.toggleSave(shared.id))}
                />
              ))}
            </div>
          )}
        </>
      ) : posts.length === 0 ? (
        <EmptyState icon="message" title="No discussions yet" actions={<button className="btn btn-primary" onClick={() => setPosting(true)}>Start a Discussion</button>}>
          Ask a question or share what's working in your practice.
        </EmptyState>
      ) : (
        <div className="post-list">{posts.map((post) => <PostRow key={post.id} post={post} />)}</div>
      )}

      {posting && <NewPostDialog onClose={() => setPosting(false)} />}
      {choosingShare && (
        <Modal title="Share a sequence" onClose={() => setChoosingShare(false)}>
          {mine.length === 0 ? (
            <EmptyState icon="sequences" title="Nothing to share yet" actions={<button className="btn btn-primary" onClick={() => navigate("/sequences")}>Go to My Sequences</button>}>
              Create a sequence with some poses first.
            </EmptyState>
          ) : (
            <div className="pick-list">
              {mine.map((s) => (
                <button key={s.id} className="pick-item" onClick={() => { setChoosingShare(false); setSharing(s); }}>
                  <strong>{s.name || "Untitled"}</strong>
                  <Icon name="chevronRight" />
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
      {sharing && <ShareSequenceDialog sequence={sharing} onClose={() => setSharing(null)} />}
    </div>
  );
}

function NewPostDialog({ onClose }: { onClose: () => void }) {
  const user = useUser();
  const { displayName } = useAuth();
  const { profile } = useData();
  const toast = useToast();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);

  async function post() {
    setBusy(true);
    try {
      const id = await createPost(user.uid, displayName || profile?.displayName || "Yoga Practitioner", title.trim(), content.trim());
      track("create_post");
      onClose();
      navigate(`/community/posts/${id}`);
    } catch {
      toast.show("Couldn't post. Check your connection and try again.", "error");
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Start a discussion"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={post} disabled={busy || !title.trim() || !content.trim()}>{busy && <Spinner small />}Post</button>
        </>
      }
    >
      <label className="field">
        <span>Title</span>
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What's on your mind?" maxLength={140} />
      </label>
      <label className="field">
        <span>Details</span>
        <textarea rows={6} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Share more…" maxLength={5000} />
      </label>
    </Modal>
  );
}
