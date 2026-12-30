import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { addGroup, deleteGroup, deleteSequence, saveSequence } from "../../data/api";
import { useUser } from "../../data/auth";
import { useData } from "../../data/store";
import { PageHeader } from "../../components/Layout";
import { Icon, type IconName } from "../../components/Icon";
import { PremiumLocked, usePremium } from "../../components/premium";
import { ConfirmDialog, EmptyState, Menu, Modal, PageLoading, useToast } from "../../components/ui";
import { formatDuration } from "../../lib/format";
import { groupColor, groupStyle } from "../../lib/groupStyle";
import { DEFAULT_GROUP, sequenceDuration, sequencePoseCount, type Pose, type Sequence } from "../../lib/models";
import { duplicateSequence, templateFrom } from "../../lib/sequenceOps";
import { ViewToggle, useCardView } from "../../components/ViewToggle";
import { NewSequenceDialog } from "./NewSequenceDialog";
import { PoseBubbles, SequenceCover } from "./SequenceCover";
import { ShareSequenceDialog } from "./ShareSequenceDialog";

export function SequencesPage() {
  const user = useUser();
  const { sequences, groups, sequencesLoaded, posesById } = useData();
  const { isPremium, billingLoaded } = usePremium();
  const navigate = useNavigate();
  const toast = useToast();
  const [newIn, setNewIn] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [deleting, setDeleting] = useState<{ kind: "sequence"; sequence: Sequence } | { kind: "group"; name: string } | null>(null);
  const [sharing, setSharing] = useState<Sequence | null>(null);
  // Each group as a shelf to scroll through, or as a list for someone with many sequences
  const [view, setView] = useCardView("sequencesView");

  if (!billingLoaded) return <PageLoading />;
  if (!isPremium) {
    const count = sequences.filter((s) => !s.isTemplate).length;
    return (
      <div className="page">
        <PageHeader title="My Sequences" />
        <PremiumLocked
          title="Build your own sequences"
          message={`Design, organize and practice your own sequences with YogaGeek Premium.${count ? ` Your ${count} ${count === 1 ? "sequence is" : "sequences are"} saved and will be here when you subscribe.` : ""}`}
        />
      </div>
    );
  }

  const regular = sequences.filter((s) => !s.isTemplate);
  const templates = sequences.filter((s) => s.isTemplate);

  const run = (action: Promise<unknown>, done?: string) =>
    action.then(() => done && toast.show(done, "success")).catch(() => toast.show("Something went wrong. Check your connection and try again.", "error"));

  const actionsFor = (sequence: Sequence) => (
    <Menu items={[
      { label: "Edit", icon: "pencil", onSelect: () => navigate(`/sequences/${sequence.id}`) },
      { label: "Practice", icon: "play", onSelect: () => navigate(`/practice/${sequence.id}`), disabled: !sequence.sections.some((s) => s.poses.length) },
      { label: "Share to Community", icon: "share", onSelect: () => setSharing(sequence) },
      "divider",
      { label: "Duplicate", icon: "copy", onSelect: () => run(saveSequence(user.uid, duplicateSequence(sequence), true), "Sequence duplicated") },
      ...(sequence.isTemplate ? [] : [{ label: "Save as Template", icon: "template" as const, onSelect: () => run(saveSequence(user.uid, templateFrom(sequence), true), "Saved as a template") }]),
      "divider",
      { label: "Delete", icon: "trash", destructive: true, onSelect: () => setDeleting({ kind: "sequence", sequence }) },
    ]} />
  );

  // The sequence worked on last, at the top
  const latest = regular.reduce<Sequence | undefined>((last, s) => (!last || s.updatedAt > last.updatedAt ? s : last), undefined);
  const propsFor = (sequence: Sequence) => ({
    sequence,
    icon: groupStyle(sequence.group || DEFAULT_GROUP, groups).icon,
    posesById,
    onOpen: () => navigate(`/sequences/${sequence.id}`),
    onPractice: () => navigate(`/practice/${sequence.id}`),
    actions: actionsFor(sequence),
  });
  /** A group's sequences, or the user's templates, as cards on a shelf or rows in a list, then one for a new one */
  const cards = (list: Sequence[], group?: string) => view === "list" ? (
    <div className="card-list">
      {list.map((sequence) => <SequenceRow key={sequence.id} {...propsFor(sequence)} />)}
      {group && <button className="card-list-new" onClick={() => setNewIn(group)}><Icon name="plus" size={18} />New sequence</button>}
    </div>
  ) : (
    <div className="shelf-row">
      {list.map((sequence) => <SequenceShelfCard key={sequence.id} {...propsFor(sequence)} />)}
      {group && (
        <button className="shelf-card new-sequence-card" onClick={() => setNewIn(group)}>
          <span><Icon name="plus" size={24} /></span>New sequence
        </button>
      )}
    </div>
  );

  return (
    <div className="page">
      <PageHeader
        title="My Sequences"
        subtitle="Your own flows, ready to practice."
        actions={
          <>
            <ViewToggle view={view} onChange={setView} />
            <button className="btn btn-secondary" onClick={() => setNaming(true)}><Icon name="folderPlus" />New Group</button>
            <button className="btn btn-primary" onClick={() => setNewIn(DEFAULT_GROUP)}><Icon name="plus" />Create Sequence</button>
          </>
        }
      />

      {!sequencesLoaded ? (
        <PageLoading />
      ) : groups.length === 0 ? (
        <EmptyState
          icon="sequences"
          title="No sequences yet"
          actions={
            <>
              <button className="btn btn-primary" onClick={() => setNewIn(DEFAULT_GROUP)}><Icon name="plus" />Create Sequence</button>
              <button className="btn btn-ghost" onClick={() => setNaming(true)}>New Group</button>
            </>
          }
        >
          Create your first sequence, or a group to organize them.
        </EmptyState>
      ) : (
        <>
          {latest && (
            <section className="latest-sequence" style={groupColor(latest.group || DEFAULT_GROUP, groups)}>
              <h2>Pick up where you left off</h2>
              <LatestCard
                sequence={latest}
                icon={groupStyle(latest.group || DEFAULT_GROUP, groups).icon}
                posesById={posesById}
                onOpen={() => navigate(`/sequences/${latest.id}`)}
                onPractice={() => navigate(`/practice/${latest.id}`)}
              />
            </section>
          )}

          {/* Each group in its color, newest first */}
          {groups.map((group) => {
            const inGroup = regular.filter((s) => (s.group || DEFAULT_GROUP) === group).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
            const style = groupStyle(group, groups);
            return (
              <section key={group} className="goal-shelf" style={groupColor(group, groups)}>
                <header>
                  <span className="goal-icon"><Icon name={style.icon} size={17} /></span>
                  <h2>{group}</h2>
                  <span className="muted">{inGroup.length}</span>
                  <Menu items={[
                    { label: "New sequence", icon: "plus", onSelect: () => setNewIn(group) },
                    "divider",
                    { label: "Delete group", icon: "trash", destructive: true, onSelect: () => setDeleting({ kind: "group", name: group }) },
                  ]} label={`${group} options`} />
                </header>
                {cards(inGroup, group)}
              </section>
            );
          })}

          {templates.length > 0 && (
            <section className="goal-shelf" style={{ "--goal": "#7ba688" } as CSSProperties}>
              <header>
                <span className="goal-icon"><Icon name="template" size={17} /></span>
                <h2>Your templates</h2>
                <span className="muted">{templates.length}</span>
              </header>
              {cards(templates)}
            </section>
          )}
        </>
      )}

      {newIn && <NewSequenceDialog group={newIn} onClose={() => setNewIn(null)} />}
      {sharing && <ShareSequenceDialog sequence={sharing} onClose={() => setSharing(null)} />}

      {naming && (
        <Modal
          title="New group"
          onClose={() => setNaming(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setNaming(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={!groupName.trim() || groups.includes(groupName.trim())} onClick={() => {
                run(addGroup(user.uid, groupName.trim()));
                setGroupName("");
                setNaming(false);
              }}>Create</button>
            </>
          }
        >
          <label className="field">
            <span>Group name</span>
            <input autoFocus value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="e.g. Morning Classes" maxLength={60} />
          </label>
          {groups.includes(groupName.trim()) && <p className="field-hint error">You already have a group with this name.</p>}
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title={deleting.kind === "group" ? `Delete “${deleting.name}”?` : `Delete “${deleting.sequence.name || "this sequence"}”?`}
          message={deleting.kind === "group"
            ? "This deletes the group and every sequence in it. This can't be undone."
            : "This permanently deletes the sequence. Copies you shared to the community stay there."}
          confirmLabel="Delete"
          destructive
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            run(deleting.kind === "group" ? deleteGroup(user.uid, deleting.name) : deleteSequence(deleting.sequence.id), "Deleted");
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}

/** What a card says about a sequence's size */
const sizeOf = (sequence: Sequence) => {
  const poses = sequencePoseCount(sequence), sections = sequence.sections.length;
  return `${poses} ${poses === 1 ? "pose" : "poses"} · ${sections} ${sections === 1 ? "section" : "sections"}`;
};

const playable = (sequence: Sequence) => sequence.sections.some((s) => s.poses.length);
const durationOf = (sequence: Sequence) => formatDuration(sequenceDuration(sequence)) || undefined;
const posesOf = (sequence: Sequence) => {
  const count = sequencePoseCount(sequence);
  return `${count} ${count === 1 ? "pose" : "poses"}`;
};

interface CardProps {
  sequence: Sequence;
  icon: IconName;
  posesById: Map<string, Pose>;
  onOpen: () => void;
  onPractice: () => void;
  actions: ReactNode;
}

/** Opens the sequence from anywhere on the card but its own buttons */
const opener = (name: string, onOpen: () => void) => ({
  onClick: onOpen,
  role: "button",
  tabIndex: 0,
  "aria-label": name,
  onKeyDown: (e: KeyboardEvent) => e.key === "Enter" && e.target === e.currentTarget && onOpen(),
});

function PlayButton({ name, onPractice, className = "collage-play" }: { name: string; onPractice: () => void; className?: string }) {
  return (
    <button className={className} aria-label={`Practice ${name}`} onClick={(e) => { e.stopPropagation(); onPractice(); }}>
      <Icon name="play" size={15} filled />
    </button>
  );
}

/** One of the user's sequences on its group's shelf: its cover with the name on it, then its first poses as circles */
function SequenceShelfCard({ sequence, icon, posesById, onOpen, onPractice, actions }: CardProps) {
  const name = sequence.name || "Untitled sequence";
  const duration = durationOf(sequence);
  return (
    <article className="shelf-card sequence-shelf-card" {...opener(name, onOpen)}>
      <SequenceCover sequence={sequence} posesById={posesById} icon={icon} className="card-cover">
        {duration && <span className="minutes-badge"><Icon name="clock" size={13} />{duration}</span>}
        <strong className="cover-title">{name}</strong>
      </SequenceCover>
      {playable(sequence) && <PlayButton name={name} onPractice={onPractice} />}
      <div className="sequence-card-foot">
        <PoseBubbles sequence={sequence} posesById={posesById} shown={3} />
        <span className="muted">{posesOf(sequence)}</span>
        <span onClick={(e) => e.stopPropagation()}>{actions}</span>
      </div>
    </article>
  );
}

/** One of the user's sequences as a row, for the list view */
function SequenceRow({ sequence, icon, posesById, onOpen, onPractice, actions }: CardProps) {
  const name = sequence.name || "Untitled sequence";
  return (
    <article className="card-list-row" {...opener(name, onOpen)}>
      <SequenceCover sequence={sequence} posesById={posesById} icon={icon} fade={0.4} className="row-cover" />
      <span className="card-list-text">
        <strong>{name}</strong>
        <span className="muted">{[durationOf(sequence), sizeOf(sequence)].filter(Boolean).join(" · ")}</span>
      </span>
      {playable(sequence) && <PlayButton name={name} onPractice={onPractice} className="row-play" />}
      <span onClick={(e) => e.stopPropagation()}>{actions}</span>
    </article>
  );
}

/** The last sequence changed, large, with Practice right there */
function LatestCard({ sequence, icon, posesById, onOpen, onPractice }: Omit<CardProps, "actions">) {
  const name = sequence.name || "Untitled sequence";
  const duration = durationOf(sequence);
  return (
    <article className="latest-card" {...opener(name, onOpen)}>
      <SequenceCover sequence={sequence} posesById={posesById} icon={icon} className="latest-cover">
        <span className="latest-chips">
          <span className="latest-group"><Icon name={icon} size={14} />{sequence.group || DEFAULT_GROUP}</span>
          {duration && <span className="minutes-badge"><Icon name="clock" size={13} />{duration}</span>}
        </span>
        <strong className="cover-title">{name}</strong>
      </SequenceCover>
      <div className="latest-body">
        {sequence.description && <p>{sequence.description}</p>}
        <span className="latest-poses">
          <PoseBubbles sequence={sequence} posesById={posesById} size={34} shown={5} />
          <span className="muted">{sizeOf(sequence)}</span>
        </span>
        {playable(sequence) && (
          <button className="btn btn-lg latest-practice" onClick={(e) => { e.stopPropagation(); onPractice(); }}>
            <Icon name="play" size={18} filled />Practice
          </button>
        )}
      </div>
    </article>
  );
}
