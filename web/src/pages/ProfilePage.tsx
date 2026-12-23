import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { openBillingPortal, updateProfileFields } from "../data/api";
import { useAuth, useUser } from "../data/auth";
import { useData } from "../data/store";
import { PageHeader } from "../components/Layout";
import { Icon } from "../components/Icon";
import { usePremium } from "../components/premium";
import { Avatar, ConfirmDialog, Modal, Segmented, Spinner, useToast } from "../components/ui";
import { formatDate, formatDuration } from "../lib/format";
import { EXPERIENCE_LEVELS, PRACTICE_TIMES, YOGA_GOALS, YOGA_STYLES, type UserProfile } from "../lib/models";

export function ProfilePage() {
  const user = useUser();
  const auth = useAuth();
  const { profile, sequences, sharedSequences, posts, billing } = useData();
  const { isPremium, trialAvailable } = usePremium();
  const toast = useToast();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [activity, setActivity] = useState<"sequences" | "discussions">("sequences");
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);

  const name = auth.displayName || profile?.displayName || "Yoga Practitioner";
  const created = sequences.filter((s) => !s.isTemplate).length;
  const shared = sharedSequences.filter((s) => s.authorId === user.uid).length;

  async function manageSubscription() {
    setOpeningPortal(true);
    try {
      location.assign(await openBillingPortal());
    } catch {
      toast.show("Couldn't open subscription settings. Please try again.", "error");
      setOpeningPortal(false);
    }
  }

  async function deleteAccount() {
    setDeleting(true);
    try {
      await auth.deleteAccount();
      navigate("/signin", { replace: true });
    } catch {
      toast.show("Your account couldn't be deleted. Please try again.", "error");
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  const subscriptionLine = (() => {
    if (!isPremium) return "Build sequences, practice them, and open community sequences.";
    if (billing.beta) return "Free beta access. Thank you for testing YogaGeek!";
    if (billing.status === "trialing" && billing.trialEnd) {
      const after = billing.cancelAtPeriodEnd ? " — won't renew" : billing.hasPaymentMethod ? ", then $4.99/month" : ". Add a card in Manage to keep Premium.";
      return `Free month ends ${formatDate(billing.trialEnd)}${after}`;
    }
    if (billing.cancelAtPeriodEnd && billing.currentPeriodEnd) return `Ends ${formatDate(billing.currentPeriodEnd)} — won't renew`;
    if (billing.status === "past_due") return "Payment didn't go through. Update your card to keep Premium.";
    if (billing.currentPeriodEnd) return `Renews ${formatDate(billing.currentPeriodEnd)}`;
    return "Active";
  })();

  const likedSequences = sharedSequences.filter((s) => profile?.likedSequenceIds.includes(s.id));
  const savedSequences = sharedSequences.filter((s) => profile?.savedSequenceIds.includes(s.id));
  const likedPosts = posts.filter((p) => profile?.likedPostIds.includes(p.id));
  const myPosts = posts.filter((p) => p.authorId === user.uid);

  return (
    <div className="page profile-page">
      <PageHeader
        title="Profile"
        actions={<button className="btn btn-secondary" onClick={() => setEditing(true)}><Icon name="pencil" size={16} />Edit Profile</button>}
      />

      <section className="profile-card card">
        <Avatar name={name} size={76} />
        <div className="profile-text">
          <h2>{name}</h2>
          <p className="muted">
            {profile?.yogaExperienceLevel ?? "Beginner"}
            {profile && profile.yearsOfPractice > 0 && ` · ${profile.yearsOfPractice} ${profile.yearsOfPractice === 1 ? "year" : "years"} of practice`}
            {profile && ` · Joined ${formatDate(profile.joinedDate)}`}
          </p>
          {profile?.bio && <p className="profile-bio">{profile.bio}</p>}
          {profile && (profile.favoriteStyles.length > 0 || profile.goals.length > 0) && (
            <div className="tag-row">
              {profile.favoriteStyles.map((s) => <span key={s} className="chip">{s}</span>)}
              {profile.goals.map((g) => <span key={g} className="chip chip-accent">{g}</span>)}
            </div>
          )}
        </div>
      </section>

      <div className="stat-row">
        <Link to="/sequences" className="stat"><strong>{created}</strong><span>Created</span></Link>
        <div className="stat"><strong>{shared}</strong><span>Shared</span></div>
        <div className="stat"><strong>{profile?.totalPracticeMinutes ? formatDuration(profile.totalPracticeMinutes * 60) : "0 min"}</strong><span>Practice</span></div>
      </div>

      <section className={`premium-card card ${isPremium ? "active" : ""}`}>
        <div className="premium-card-icon"><Icon name={isPremium ? "check" : "sparkles"} size={22} /></div>
        <div className="premium-card-text">
          <h2>YogaGeek Premium</h2>
          <p>{subscriptionLine}</p>
        </div>
        {billing.beta ? null : isPremium ? (
          <button className="btn btn-secondary" onClick={manageSubscription} disabled={openingPortal}>{openingPortal && <Spinner small />}Manage</button>
        ) : (
          <Link className="btn btn-primary" to="/premium">{trialAvailable ? "Try free for a month" : "Subscribe"}</Link>
        )}
      </section>

      <section className="card activity">
        <div className="activity-head">
          <h2>Community Activity</h2>
          <Segmented value={activity} onChange={setActivity} options={[{ value: "sequences", label: "Sequences" }, { value: "discussions", label: "Discussions" }]} />
        </div>
        {activity === "sequences" ? (
          <ActivityList
            groups={[
              { title: "Liked", icon: "heart", items: likedSequences.map((s) => ({ id: s.id, title: s.sequence.name || "Untitled", sub: `by ${s.authorName}`, to: `/community/sequences/${s.id}` })) },
              { title: "Saved", icon: "bookmark", items: savedSequences.map((s) => ({ id: s.id, title: s.sequence.name || "Untitled", sub: `by ${s.authorName}`, to: `/community/sequences/${s.id}` })) },
              { title: "Shared by you", icon: "share", items: sharedSequences.filter((s) => s.authorId === user.uid).map((s) => ({ id: s.id, title: s.sequence.name || "Untitled", sub: `${s.likesCount} likes · ${s.commentsCount} comments`, to: `/community/sequences/${s.id}` })) },
            ]}
          />
        ) : (
          <ActivityList
            groups={[
              { title: "Started by you", icon: "message", items: myPosts.map((p) => ({ id: p.id, title: p.title, sub: `${p.repliesCount} replies`, to: `/community/posts/${p.id}` })) },
              { title: "Liked", icon: "heart", items: likedPosts.map((p) => ({ id: p.id, title: p.title, sub: `by ${p.authorName}`, to: `/community/posts/${p.id}` })) },
            ]}
          />
        )}
      </section>

      <section className="card account">
        <h2>Account</h2>
        <p className="muted">{user.email}</p>
        <div className="account-actions">
          <button className="btn btn-secondary" onClick={() => setConfirmSignOut(true)}><Icon name="logOut" size={16} />Sign Out</button>
          <button className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}><Icon name="trash" size={16} />Delete Account</button>
        </div>
        <p className="fine-print">
          <a href="/terms.html">Terms of Service</a> · <a href="/privacy.html">Privacy Policy</a> · <a href="mailto:support@yogatechie.com">Support</a> · © 2026 YogaGeek LLC
        </p>
      </section>

      {editing && profile && <EditProfileDialog profile={profile} name={name} onClose={() => setEditing(false)} />}
      {confirmSignOut && (
        <ConfirmDialog title="Sign out?" message="You can sign back in anytime." confirmLabel="Sign Out" onCancel={() => setConfirmSignOut(false)}
          onConfirm={() => auth.signOut().then(() => navigate("/signin", { replace: true }))} />
      )}
      {confirmDelete && (
        <ConfirmDialog
          title="Delete your account?"
          destructive
          busy={deleting}
          confirmLabel={deleting ? "Deleting…" : "Delete Account"}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={deleteAccount}
          message={
            <>
              <p>This permanently deletes your account, your profile and sequences, and everything you've shared, posted or commented in the community. This can't be undone.</p>
              {isPremium && !billing.beta && <p>A Premium subscription you started on this website is cancelled with it.</p>}
            </>
          }
        />
      )}
    </div>
  );
}

function ActivityList({ groups }: { groups: { title: string; icon: "heart" | "bookmark" | "share" | "message"; items: { id: string; title: string; sub: string; to: string }[] }[] }) {
  if (groups.every((g) => g.items.length === 0)) return <p className="muted">Nothing here yet. Like, save, or share something in the Community.</p>;
  return (
    <div className="activity-groups">
      {groups.filter((g) => g.items.length).map((group) => (
        <div key={group.title}>
          <h3><Icon name={group.icon} size={16} />{group.title} <span className="muted">{group.items.length}</span></h3>
          <ul className="activity-list">
            {group.items.map((item) => (
              <li key={item.id}><Link to={item.to}><strong>{item.title}</strong><span className="muted">{item.sub}</span><Icon name="chevronRight" size={16} /></Link></li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function EditProfileDialog({ profile, name, onClose }: { profile: UserProfile; name: string; onClose: () => void }) {
  const user = useUser();
  const auth = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    displayName: name,
    bio: profile.bio,
    yogaExperienceLevel: profile.yogaExperienceLevel,
    yearsOfPractice: profile.yearsOfPractice,
    favoriteStyles: profile.favoriteStyles,
    goals: profile.goals,
    preferredPracticeTimes: profile.preferredPracticeTimes,
  });
  const [busy, setBusy] = useState(false);
  const toggleIn = (key: "favoriteStyles" | "goals" | "preferredPracticeTimes", value: string) =>
    setForm((f) => ({ ...f, [key]: f[key].includes(value) ? f[key].filter((v) => v !== value) : [...f[key], value] }));

  async function save() {
    setBusy(true);
    try {
      const displayName = form.displayName.trim() || "Yoga Practitioner";
      await updateProfileFields(user.uid, { ...form, displayName, bio: form.bio.trim() });
      if (displayName !== auth.displayName) await auth.setDisplayName(displayName);
      toast.show("Profile saved", "success");
      onClose();
    } catch {
      toast.show("Couldn't save your profile. Check your connection and try again.", "error");
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Edit Profile"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>{busy && <Spinner small />}Save</button>
        </>
      }
    >
      <div className="detail-grid">
        <label className="field">
          <span>Display name</span>
          <input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} maxLength={60} />
        </label>
        <label className="field">
          <span>Years of practice</span>
          <input type="number" min={0} max={80} value={form.yearsOfPractice} onChange={(e) => setForm({ ...form, yearsOfPractice: Math.max(0, parseInt(e.target.value || "0", 10) || 0) })} />
        </label>
      </div>
      <label className="field">
        <span>Bio</span>
        <textarea rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="A little about your practice" maxLength={500} />
      </label>
      <div className="field">
        <span className="field-label">Experience</span>
        <div className="choice-grid">
          {EXPERIENCE_LEVELS.map((level) => (
            <button type="button" key={level.value} className={`choice ${form.yogaExperienceLevel === level.value ? "selected" : ""}`} onClick={() => setForm({ ...form, yogaExperienceLevel: level.value })}>
              <strong>{level.value}</strong><span>{level.detail}</span>
            </button>
          ))}
        </div>
      </div>
      <ChipPicker label="Favorite styles" options={YOGA_STYLES} selected={form.favoriteStyles} onToggle={(v) => toggleIn("favoriteStyles", v)} />
      <ChipPicker label="Goals" options={YOGA_GOALS} selected={form.goals} onToggle={(v) => toggleIn("goals", v)} />
      <ChipPicker label="Preferred practice times" options={PRACTICE_TIMES.map((t) => t.value)} selected={form.preferredPracticeTimes} onToggle={(v) => toggleIn("preferredPracticeTimes", v)} />
    </Modal>
  );
}

function ChipPicker({ label, options, selected, onToggle }: { label: string; options: readonly string[]; selected: string[]; onToggle: (value: string) => void }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="tag-row">
        {options.map((option) => (
          <button type="button" key={option} className={`chip chip-button ${selected.includes(option) ? "selected" : ""}`} aria-pressed={selected.includes(option)} onClick={() => onToggle(option)}>
            {selected.includes(option) && <Icon name="check" size={13} />}{option}
          </button>
        ))}
      </div>
    </div>
  );
}
