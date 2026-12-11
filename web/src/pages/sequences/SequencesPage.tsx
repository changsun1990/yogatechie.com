import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { addGroup, deleteGroup, deleteSequence, saveSequence } from "../../data/api";
import { useUser } from "../../data/auth";
import { useData } from "../../data/store";
import { PageHeader } from "../../components/Layout";
import { SequenceCard } from "../../components/cards";
import { Icon } from "../../components/Icon";
import { PremiumLocked, usePremium } from "../../components/premium";
import { ConfirmDialog, EmptyState, Menu, Modal, PageLoading, useToast } from "../../components/ui";
import { DEFAULT_GROUP, type Sequence } from "../../lib/models";
import { duplicateSequence, templateFrom } from "../../lib/sequenceOps";
import { NewSequenceDialog } from "./NewSequenceDialog";
import { ShareSequenceDialog } from "./ShareSequenceDialog";

export function SequencesPage() {
  const user = useUser();
  const { sequences, groups, sequencesLoaded } = useData();
  const { isPremium, billingLoaded } = usePremium();
  const navigate = useNavigate();
  const toast = useToast();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [newIn, setNewIn] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [deleting, setDeleting] = useState<{ kind: "sequence"; sequence: Sequence } | { kind: "group"; name: string } | null>(null);
  const [sharing, setSharing] = useState<Sequence | null>(null);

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

  const toggle = (group: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (next.has(group)) next.delete(group);
    else next.add(group);
    return next;
  });

  return (
    <div className="page">
      <PageHeader
        title="My Sequences"
        subtitle={regular.length ? `${regular.length} ${regular.length === 1 ? "sequence" : "sequences"} in ${groups.length} ${groups.length === 1 ? "group" : "groups"}` : undefined}
        actions={
          <>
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
        <div className="group-list">
          {groups.map((group) => {
            const inGroup = regular.filter((s) => (s.group || DEFAULT_GROUP) === group);
            const open = !collapsed.has(group);
            return (
              <section key={group} className="group">
                <header className="group-header">
                  <button className="group-toggle" onClick={() => toggle(group)} aria-expanded={open}>
                    <Icon name="folder" />
                    <span className="group-name">{group}</span>
                    <span className="muted">{inGroup.length}</span>
                    <Icon name={open ? "chevronDown" : "chevronRight"} size={18} className="muted" />
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setNewIn(group)}><Icon name="plus" size={16} />Add</button>
                  <Menu items={[{ label: "Delete Group", icon: "trash", destructive: true, onSelect: () => setDeleting({ kind: "group", name: group }) }]} />
                </header>
                {open && (
                  inGroup.length ? (
                    <div className="sequence-grid">
                      {inGroup.map((s) => <SequenceCard key={s.id} sequence={s} onOpen={() => navigate(`/sequences/${s.id}`)} actions={actionsFor(s)} />)}
                    </div>
                  ) : (
                    <button className="add-tile" onClick={() => setNewIn(group)}><Icon name="plus" />Add a sequence to {group}</button>
                  )
                )}
              </section>
            );
          })}

          {templates.length > 0 && (
            <section className="group">
              <header className="group-header">
                <button className="group-toggle" onClick={() => toggle("__templates")} aria-expanded={!collapsed.has("__templates")}>
                  <Icon name="template" />
                  <span className="group-name">Templates</span>
                  <span className="muted">{templates.length}</span>
                  <Icon name={collapsed.has("__templates") ? "chevronRight" : "chevronDown"} size={18} className="muted" />
                </button>
              </header>
              {!collapsed.has("__templates") && (
                <div className="sequence-grid">
                  {templates.map((s) => <SequenceCard key={s.id} sequence={s} onOpen={() => navigate(`/sequences/${s.id}`)} actions={actionsFor(s)} />)}
                </div>
              )}
            </section>
          )}
        </div>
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
