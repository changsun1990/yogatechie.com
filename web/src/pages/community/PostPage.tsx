import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../../firebase";
import { addReply, listenToReplies } from "../../data/api";
import { useAuth, useUser } from "../../data/auth";
import { useReactions } from "../../data/reactions";
import { useData } from "../../data/store";
import { Icon } from "../../components/Icon";
import { Avatar, EmptyState, PageLoading } from "../../components/ui";
import { formatRelative } from "../../lib/format";
import { parsePost, type Comment, type Post } from "../../lib/models";
import { CommentsSection } from "./SharedSequencePage";

/** A discussion and its replies; free for everyone */
export function PostPage() {
  const { postId = "" } = useParams();
  const user = useUser();
  const { displayName } = useAuth();
  const { posts, profile } = useData();
  const reactions = useReactions();
  const [replies, setReplies] = useState<Comment[] | null>(null);
  // Older posts aren't in the latest-50 list, so the post is also read on its own
  const [single, setSingle] = useState<Post | null | undefined>(undefined);
  const post = posts.find((p) => p.id === postId) ?? single;

  useEffect(() => listenToReplies(postId, setReplies), [postId]);
  useEffect(() => onSnapshot(doc(db, "posts", postId), (snapshot) => setSingle(snapshot.exists() ? parsePost(snapshot.id, snapshot.data()) : null), () => setSingle(null)), [postId]);

  if (post === undefined) return <PageLoading />;
  if (post === null) {
    return (
      <div className="page">
        <EmptyState icon="message" title="Discussion not found" actions={<Link className="btn btn-secondary" to="/community?tab=discussions">Back to Discussions</Link>} />
      </div>
    );
  }

  const liked = reactions.postLiked(post.id);
  return (
    <div className="page post-page">
      <Link className="back-link" to="/community?tab=discussions"><Icon name="chevronLeft" size={18} />Discussions</Link>
      <article className="card post-article">
        <h1>{post.title}</h1>
        <p className="byline"><Avatar name={post.authorName} size={26} /> <strong>{post.authorName}</strong> · {formatRelative(post.createdAt)}</p>
        <p className="post-content">{post.content}</p>
        <div className="reaction-row">
          <button className={`reaction ${liked ? "liked" : ""}`} onClick={() => reactions.togglePostLike(post.id)} aria-pressed={liked}>
            <Icon name="heart" size={18} filled={liked} />{post.likesCount} {post.likesCount === 1 ? "like" : "likes"}
          </button>
        </div>
      </article>
      <CommentsSection
        title="Replies"
        flat
        comments={replies}
        count={post.repliesCount}
        onPost={(content) => addReply(user.uid, displayName || profile?.displayName || "Yoga Practitioner", post.id, content)}
      />
    </div>
  );
}
