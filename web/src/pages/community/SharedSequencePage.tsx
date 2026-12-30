import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { addComment, listenToComments, saveSequence } from "../../data/api";
import { useAuth, useUser } from "../../data/auth";
import { useReactions } from "../../data/reactions";
import { useData } from "../../data/store";
import { SequenceMeta } from "../../components/cards";
import { Icon } from "../../components/Icon";
import { PoseImage } from "../../components/PoseImage";
import { SideBadge } from "../../components/SideBadge";
import { PremiumLocked, usePremium } from "../../components/premium";
import { Avatar, CueText, EmptyState, Modal, PageLoading, Spinner, useToast } from "../../components/ui";
import { track } from "../../lib/analytics";
import { formatDuration, formatRelative } from "../../lib/format";
import { DEFAULT_GROUP, displayName, displaySanskrit, repetitionsOf, sectionDuration, type Comment } from "../../lib/models";
import { sequenceFromShared } from "../../lib/sequenceOps";

export function SharedSequencePage() {
  const { sharedId = "" } = useParams();
  const user = useUser();
  const { displayName: myName } = useAuth();
  const { sharedSequences, posesById, groups, profile } = useData();
  const { isPremium, billingLoaded, requirePremium, canOpenShared } = usePremium();
  const reactions = useReactions();
  const toast = useToast();
  const navigate = useNavigate();
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [saving, setSaving] = useState(false);
  const shared = sharedSequences.find((s) => s.id === sharedId);

  useEffect(() => (isPremium && sharedId ? listenToComments(sharedId, setComments) : undefined), [isPremium, sharedId]);

  if (!billingLoaded) return <PageLoading />;
  if (!canOpenShared(sharedId)) return <div className="page"><PremiumLocked title="Community sequences" message="Open, practice and save the sequences other yogis share with YogaGeek Premium." /></div>;
  if (!shared) {
    return (
      <div className="page">
        <EmptyState icon="community" title="Sequence not found" actions={<Link className="btn btn-secondary" to="/community">Back to Community</Link>}>
          It may have been removed by its author.
        </EmptyState>
      </div>
    );
  }

  const { sequence } = shared;
  const authorName = myName || profile?.displayName || "Yoga Practitioner";

  return (
    <div className="page shared-page">
      <Link className="back-link" to="/community"><Icon name="chevronLeft" size={18} />Community</Link>

      <header className="shared-header card">
        <div className="shared-header-text">
          <h1>{sequence.name || "Untitled sequence"}</h1>
          <p className="byline"><Avatar name={shared.authorName} size={26} /> by <strong>{shared.authorName}</strong> · {formatRelative(shared.sharedAt)}</p>
          {sequence.description && <p className="shared-description">{sequence.description}</p>}
          <SequenceMeta sequence={sequence} />
        </div>
        <div className="shared-actions">
          <button className="btn btn-primary btn-lg" onClick={() => navigate(`/practice/shared/${shared.id}`)} disabled={!sequence.sections.some((s) => s.poses.length)}>
            <Icon name="play" />Practice
          </button>
          <button className="btn btn-secondary" onClick={() => requirePremium(() => setSaving(true))}><Icon name="copy" size={17} />Save to My Sequences</button>
          <div className="reaction-row">
            <button className={`reaction ${reactions.liked(shared.id) ? "liked" : ""}`} onClick={() => requirePremium(() => reactions.toggleLike(shared.id))} aria-pressed={reactions.liked(shared.id)}>
              <Icon name="heart" size={18} filled={reactions.liked(shared.id)} />{shared.likesCount} {shared.likesCount === 1 ? "like" : "likes"}
            </button>
            <button className={`reaction ${reactions.saved(shared.id) ? "saved" : ""}`} onClick={() => requirePremium(() => reactions.toggleSave(shared.id))} aria-pressed={reactions.saved(shared.id)}>
              <Icon name="bookmark" size={18} filled={reactions.saved(shared.id)} />{reactions.saved(shared.id) ? "Saved" : "Save"}
            </button>
          </div>
        </div>
      </header>

      <div className="shared-sections">
        {sequence.sections.map((section, index) => (
          <section key={section.id} className="card shared-section">
            <header>
              <span className="section-number">{index + 1}</span>
              <h2>{section.name}</h2>
              {repetitionsOf(section) > 1 && <span className="reps-badge" title={`${repetitionsOf(section)} rounds`}>×{repetitionsOf(section)}</span>}
              <span className="muted">{section.poses.length} {section.poses.length === 1 ? "pose" : "poses"}{sectionDuration(section) > 0 && ` · ${formatDuration(sectionDuration(section))}`}</span>
            </header>
            <ol className="shared-pose-list">
              {section.poses.map((entry) => {
                const pose = posesById.get(entry.poseId);
                return (
                  <li key={entry.id}>
                    {pose ? <Link to={`/poses/${encodeURIComponent(pose.id)}`}><PoseImage pose={pose} className="thumb" mirrored={entry.mirrored} /></Link> : <PoseImage className="thumb" />}
                    <div className="shared-pose-text">
                      <span className="pose-row-title">
                        <strong>{displayName(entry, pose)}</strong>
                        {repetitionsOf(entry) > 1 && <span className="reps-badge">×{repetitionsOf(entry)}</span>}
                        <SideBadge entry={entry} pose={pose} switchSides={!!section.switchSides && repetitionsOf(section) > 1} />
                      </span>
                      {displaySanskrit(entry, pose) && <span className="sanskrit">{displaySanskrit(entry, pose)}</span>}
                      {entry.breath && <span className="small"><Icon name="wind" size={13} /> {entry.breath}</span>}
                      {entry.customCues.length > 0 && (
                        <ul className="cue-list compact">{entry.customCues.map((cue, i) => <li key={i}><CueText cue={cue} /></li>)}</ul>
                      )}
                    </div>
                    {entry.duration !== undefined && <span className="chip"><Icon name="clock" size={13} />{formatDuration(entry.duration)}</span>}
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>

      {/* Comments are part of Premium, also on the welcome sequence */}
      {isPremium && (
        <CommentsSection
          comments={comments}
          onPost={(content, parentId) => addComment(user.uid, authorName, shared.id, content, parentId)}
          count={shared.commentsCount}
        />
      )}

      {saving && (
        <SaveToGroupDialog
          groups={groups}
          onClose={() => setSaving(false)}
          onSave={async (group) => {
            await saveSequence(user.uid, sequenceFromShared(sequence, group), true);
            track("save_community_sequence");
            toast.show(`Saved to ${group}`, "success");
            setSaving(false);
          }}
        />
      )}
    </div>
  );
}

function SaveToGroupDialog({ groups, onSave, onClose }: { groups: string[]; onSave: (group: string) => Promise<void>; onClose: () => void }) {
  const options = groups.length ? groups : [DEFAULT_GROUP];
  const [group, setGroup] = useState(options[0]);
  const [newGroup, setNewGroup] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const chosen = group === "__new" ? newGroup.trim() : group;
  return (
    <Modal
      title="Save to My Sequences"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !chosen} onClick={() => {
            setBusy(true);
            onSave(chosen).catch(() => { toast.show("Couldn't save. Check your connection and try again.", "error"); setBusy(false); });
          }}>{busy && <Spinner small />}Save</button>
        </>
      }
    >
      <p className="muted modal-lead">A copy goes into your sequences, where you can change it however you like.</p>
      <label className="field">
        <span>Group</span>
        <select className="select" value={group} onChange={(e) => setGroup(e.target.value)}>
          {options.map((g) => <option key={g} value={g}>{g}</option>)}
          <option value="__new">New group…</option>
        </select>
      </label>
      {group === "__new" && (
        <label className="field">
          <span>New group name</span>
          <input autoFocus value={newGroup} onChange={(e) => setNewGroup(e.target.value)} maxLength={60} />
        </label>
      )}
    </Modal>
  );
}

/** Comments with one level of replies, as in the app */
export function CommentsSection({ comments, onPost, count, title = "Comments", flat = false }: {
  comments: Comment[] | null;
  onPost: (content: string, parentId?: string) => Promise<void>;
  count: number;
  title?: string;
  flat?: boolean;
}) {
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function post() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await onPost(text.trim(), replyTo?.id);
      setText("");
      setReplyTo(null);
    } catch {
      toast.show("Couldn't post. Check your connection and try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="comments card">
      <h2>{title} <span className="muted">{count}</span></h2>
      <div className="comment-composer">
        {replyTo && (
          <div className="replying-to">
            Replying to <strong>{replyTo.authorName}</strong>
            <button className="link-small" onClick={() => setReplyTo(null)}>Cancel</button>
          </div>
        )}
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={replyTo ? "Write a reply…" : flat ? "Write a reply…" : "Add a comment…"} maxLength={2000}
          onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && post()} />
        <button className="btn btn-primary" onClick={post} disabled={busy || !text.trim()}>{busy && <Spinner small />}Post</button>
      </div>
      {comments === null ? <div className="page-loading small"><Spinner /></div> : comments.length === 0 ? (
        <p className="muted">No {flat ? "replies" : "comments"} yet. Start the conversation.</p>
      ) : (
        <ul className="comment-list">
          {comments.map((comment) => (
            <li key={comment.id}>
              <CommentView comment={comment} onReply={flat ? undefined : () => setReplyTo(comment)} />
              {comment.replies.length > 0 && (
                <ul className="reply-list">
                  {comment.replies.map((reply) => <li key={reply.id}><CommentView comment={reply} /></li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CommentView({ comment, onReply }: { comment: Comment; onReply?: () => void }) {
  return (
    <div className="comment">
      <Avatar name={comment.authorName} size={32} />
      <div>
        <p className="comment-meta"><strong>{comment.authorName}</strong> <span className="muted">{formatRelative(comment.createdAt)}</span></p>
        <p className="comment-body">{comment.content}</p>
        {onReply && <button className="link-small" onClick={onReply}>Reply</button>}
      </div>
    </div>
  );
}
