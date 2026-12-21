import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useData } from "../data/store";
import { useAccountLinks } from "../components/guest";
import { Icon } from "../components/Icon";
import { DifficultyBadge } from "../components/PoseImage";
import { searchPoses } from "../lib/poseSearch";
import { playPronunciation } from "../lib/speech";
import type { Pose } from "../lib/models";

/** Pictures for this page, which ship with the app */
const picture = (file: string) => `${import.meta.env.BASE_URL}landing/${file}`;

/** Shown until the pose library loads, and if it can't */
const SAMPLE_POSES = [
  { file: "mountain-pose.jpg", name: "Mountain Pose", sanskrit: "Tadasana" },
  { file: "downward-facing-dog.jpg", name: "Downward-Facing Dog", sanskrit: "Adho Mukha Svanasana" },
  { file: "warrior-ii.jpg", name: "Warrior II", sanskrit: "Virabhadrasana II" },
  { file: "tree-pose.jpg", name: "Tree Pose", sanskrit: "Vrksasana" },
  { file: "child-pose.jpg", name: "Child's Pose", sanskrit: "Balasana" },
  { file: "triangle-pose.jpg", name: "Triangle Pose", sanskrit: "Trikonasana" },
  { file: "cobra-pose.jpg", name: "Cobra Pose", sanskrit: "Bhujangasana" },
  { file: "chair-pose.jpg", name: "Chair Pose", sanskrit: "Utkatasana" },
];

/** Well-known poses to lead with, found by search so they don't depend on the library's IDs */
const STARTERS = ["mountain", "downward facing dog", "warrior 2", "tree", "child", "triangle", "cobra", "chair", "bridge", "pigeon"];

interface MarqueeItem {
  key: string;
  to: string;
  image: string;
  name: string;
  sanskrit: string;
}

const AI_QUESTION = "faq-ai";

const FAQ: { question: string; answer: ReactNode; id?: string }[] = [
  {
    id: AI_QUESTION,
    question: "How does YogaGeek use AI?",
    answer: <>Everything about each pose, from its image to its teaching cues and alignment notes, starts with AI. Then every part is carefully reviewed and refined by people, to make it as accurate as it can be. The practice voice and Sanskrit pronunciations are AI-generated too. More in our <a href="/terms.html#ai-content">Terms of Service</a>.</>,
  },
  { question: "Do I need an account to look around?", answer: "No. You can start exploring the pose library right away. A free account opens every pose and the community discussions." },
  { question: "What's free, and what's Premium?", answer: "Exploring the pose library (names, pronunciation, cues, alignment and variations) and community discussions are free with an account. Building and practicing your own sequences, and opening the sequences others share, are part of Premium." },
  { question: "How does the free month work?", answer: "Start Premium and your first 30 days are free. You'll add a card when you start, but you won't be charged until the trial ends. Cancel anytime during the trial from your Profile and you won't pay anything. The free month is available once per account." },
  { question: "Is YogaGeek a substitute for a yoga teacher?", answer: "No. YogaGeek is designed mainly for yoga instructors and learners, as a tool for learning poses and planning classes and practice. Yoga carries a risk of injury, so check with a doctor or a yoga instructor before starting a new practice, especially if you have a health condition." },
];

/** Home for people who haven't signed in: what YogaGeek does, shown rather than told, with the pose library to try */
export function WelcomePage() {
  const { poses, posesById } = useData();
  const links = useAccountLinks("/");
  const count = poses.length ? `${poses.length}` : "370+";

  const starters = useMemo(() => {
    const found = new Map<string, Pose>();
    for (const term of STARTERS) {
      const pose = searchPoses(term, poses).find((p) => p.imageURL);
      if (pose) found.set(pose.id, pose);
    }
    return [...found.values()];
  }, [poses]);

  // The well-known poses first, then others from across the library
  const marquee = useMemo<MarqueeItem[]>(() => {
    const withImages = poses.filter((p) => p.imageURL && !starters.includes(p));
    const step = Math.max(1, Math.floor(withImages.length / 8));
    const picked = [...starters, ...withImages.filter((_, i) => i % step === 0).slice(0, 18 - starters.length)];
    if (picked.length < 8) {
      return SAMPLE_POSES.map((p) => ({ key: p.file, to: "/explore", image: picture(p.file), name: p.name, sanskrit: p.sanskrit }));
    }
    return picked.map((p) => ({ key: p.id, to: `/poses/${encodeURIComponent(p.id)}`, image: p.imageURL, name: p.nameEnglish, sanskrit: p.nameSanskrit }));
  }, [poses, starters]);

  const showcase = posesById.get("dancers-pose");

  // The address holds the page's route, so the slogan opens its FAQ answer itself rather than linking to it
  const showAI = () => {
    const answer = document.getElementById(AI_QUESTION) as HTMLDetailsElement | null;
    if (!answer) return;
    answer.open = true;
    answer.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="landing">
      <section className="lp-hero">
        <button type="button" className="lp-ai-pill" onClick={showAI}>
          <span><strong>Made with AI</strong><em>, Crafted with Care, Perfected by People</em></span>
        </button>
        <h1>Design your perfect <em>yoga flow</em></h1>
        <p className="lp-lead">
          Learn {count} poses with Sanskrit pronunciation and teaching cues, build sequences section by section,
          and practice them with guided timers and a calm voice, for your own mat or the classes you teach.
        </p>
        <div className="hero-actions center">
          <Link className="btn btn-primary btn-lg" to="/explore"><Icon name="explore" />Start exploring poses</Link>
          <Link className="btn btn-secondary btn-lg" to={links.signUp}>Create a free account</Link>
        </div>
        <p className="lp-note">Already have an account? <Link to={links.signIn}>Sign in</Link></p>
      </section>

      <PoseMarquee items={marquee} />

      <section className="lp-stats">
        <div><strong>{count}</strong><span>poses with cues</span></div>
        <div><strong>English + Sanskrit</strong><span>names, with pronunciation</span></div>
        <div><strong>Timers + voice</strong><span>for guided practice</span></div>
        <div><strong>Spotify + Apple Music</strong><span>or YogaGeek's own music</span></div>
      </section>

      <div className="lp-section-head">
        <span className="lp-kicker">Everything in one place</span>
        <h2>From your first pose to your next favorite flow</h2>
        <p>Learn the poses, put them together your way, and practice without staring at a screen.</p>
      </div>

      <section className="lp-feature">
        <div className="lp-feature-copy">
          <h3>A pose library you'll actually use</h3>
          <p>
            Every pose with English and Sanskrit names, recorded pronunciation, teaching cues, alignment, muscle groups
            and variations. Search the way you think: “warrior 2” and “shirshasana” both work.
          </p>
          <Link className="lp-link" to="/explore">Start exploring <Icon name="chevronRight" size={16} /></Link>
        </div>
        <PoseShowcase pose={showcase} />
      </section>

      <section className="lp-feature reverse">
        <div className="lp-feature-copy">
          <h3>Build sequences section by section</h3>
          <p>
            Warm up, peak, cool down. Organize poses into sections, drag to reorder, and set how long to hold each one
            with breath notes and your own cues. Save templates for the classes you teach again and again.
          </p>
          <div className="lp-chips"><span>Drag &amp; drop</span><span>Pose &amp; section timers</span><span>Breath notes</span><span>Your own cues</span><span>Templates</span><span>Groups</span></div>
        </div>
        <SequenceMock />
      </section>

      <section className="lp-feature">
        <div className="lp-feature-copy">
          <h3>Practice with a calm, guided voice</h3>
          <p>
            Practice mode shows one pose at a time with its photo, breath and cues, keeps time for you, and reads names
            and cues aloud in a natural voice, with music from YogaGeek, Spotify or Apple Music underneath.
          </p>
          <div className="lp-chips"><span>Pose-by-pose timers</span><span>Natural voice</span><span>Chimes between sections</span><span>Music</span></div>
        </div>
        <PracticeMock />
      </section>

      <section className="lp-feature reverse">
        <div className="lp-feature-copy">
          <h3>Share flows with people who get it</h3>
          <p>
            Join discussions with yogis everywhere, practice the sequences others share, and publish your own for others
            to like, save and comment on.
          </p>
          <div className="lp-chips"><span>Discussions</span><span>Like &amp; save</span><span>Practice it</span><span>Comment</span><span>Share your own</span></div>
        </div>
        <CommunityMock />
      </section>


      <div className="lp-section-head">
        <span className="lp-kicker">How it works</span>
        <h2>Three steps to your own flow</h2>
      </div>
      <section className="lp-steps">
        <div><h3>Explore</h3><p>Browse the pose library: learn names, pronunciation, cues and alignment.</p></div>
        <div><h3>Build</h3><p>Start from scratch, a template, or a community sequence, and make it yours.</p></div>
        <div><h3>Practice &amp; share</h3><p>Press play for a guided session, then share the flow with the community.</p></div>
      </section>


      <div className="lp-section-head">
        <span className="lp-kicker">Questions</span>
        <h2>Good to know</h2>
      </div>
      <section className="lp-faq">
        {FAQ.map(({ question, answer, id }) => (
          <details key={question} id={id}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>

      <section className="lp-closing">
        <h2>Ready to design your <em>flow</em>?</h2>
        <p>Start with the poses: no account needed. When you're ready, a free account opens them all.</p>
        <div className="hero-actions center">
          <Link className="btn btn-lg lp-closing-primary" to="/explore">Start exploring poses</Link>
          <Link className="btn btn-lg lp-closing-secondary" to={links.signUp}>Create a free account</Link>
        </div>
      </section>

      <footer className="lp-footer">
        <a className="lp-footer-iphone" href="/iphone.html">YogaGeek for iPhone <span className="soon-badge">Coming soon</span></a>
        <a href="/poses/">Yoga pose library</a>
        <a href="/privacy.html">Privacy Policy</a>
        <a href="/terms.html">Terms of Service</a>
        <a href="/credits.html">Credits</a>
        <a href="mailto:support@yogatechie.com">Support</a>
        <p className="lp-footer-company">&copy; 2026 YogaGeek LLC. All rights reserved.</p>
      </footer>
    </div>
  );
}

/** Poses gliding past under the hero; hovering pauses it, and it holds still for people who prefer less motion */
function PoseMarquee({ items }: { items: MarqueeItem[] }) {
  return (
    <div className="lp-marquee">
      <div className="lp-marquee-track">
        {[0, 1].map((copy) => items.map((item) => (
          <Link
            key={`${copy}-${item.key}`}
            to={item.to}
            className="lp-marquee-card"
            // The second copy only makes the loop seamless
            aria-hidden={copy === 1 || undefined}
            tabIndex={copy === 1 ? -1 : undefined}
          >
            <img src={item.image} alt="" loading="lazy" />
            <span><strong>{item.name}</strong>{item.sanskrit && <i>{item.sanskrit}</i>}</span>
          </Link>
        )))}
      </div>
    </div>
  );
}

/** A real pose from the library, like its page, with pronunciation to try */
function PoseShowcase({ pose }: { pose?: Pose }) {
  const name = pose?.nameEnglish ?? "Dancer's Pose";
  const sanskrit = pose?.nameSanskrit ?? "Natarajasana";
  const cues = pose?.sampleCues.length ? pose.sampleCues.slice(0, 3) : [
    "Root down through your standing foot, lifting through the crown of your head.",
    "Reach back with one hand to grasp the inner arch of your foot or ankle.",
    "Kick your lifted foot into your hand, simultaneously reaching your opposite arm forward.",
  ];
  return (
    <div className="lp-visual lp-showcase card">
      <img src={pose?.imageURL || picture("dancers-pose.jpg")} alt={name} loading="lazy" />
      <div className="lp-showcase-body">
        <strong>{name}</strong>
        <div className="sanskrit-row">
          <span className="sanskrit-name">{sanskrit}</span>
          {/* Until the library loads, the sample plays the pose's own recording rather than the browser's voice */}
          <button className="listen-btn" onClick={() => playPronunciation(pose ? pose.pronunciationAudioURL : picture("dancers-pose-sanskrit.mp3"), pose?.pronunciation || sanskrit)}>
            <Icon name="volume" size={16} />Listen
          </button>
        </div>
        <div className="tag-row">
          <DifficultyBadge difficulty={pose?.difficulty || "Intermediate"} />
          {(pose?.categories ?? []).slice(0, 2).map((c) => <span key={c} className="chip">{c}</span>)}
        </div>
        <ul className="cue-list">{cues.map((cue) => <li key={cue}>{cue}</li>)}</ul>
      </div>
    </div>
  );
}

function SequenceMock() {
  return (
    <div className="lp-visual app-window" aria-hidden="true">
      <div className="window-bar"><span /><span /><span /><p>yogatechie.com/app</p></div>
      <div className="window-body">
        <div className="seq-title">
          <h4>Morning Flow</h4>
          <span className="mini-btn"><Icon name="play" size={13} />Practice</span>
        </div>
        <div className="seq-meta"><span>3 sections</span><span>11 poses</span><span>24 min</span></div>
        <div className="mini-section">
          <header><b>1</b>Warm Up<span>4 poses · 6 min</span></header>
          <MiniPose file="mountain-pose.jpg" name="Mountain Pose" sanskrit="Tadasana" time="1 min" />
          <MiniPose file="child-pose.jpg" name="Child's Pose" sanskrit="Balasana" time="90s" />
          <MiniPose file="cobra-pose.jpg" name="Cobra Pose" sanskrit="Bhujangasana" time="45s" />
        </div>
        <div className="mini-section">
          <header><b>2</b>Standing Flow<span>5 poses · 12 min</span></header>
          <MiniPose file="warrior-ii.jpg" name="Warrior II" sanskrit="Virabhadrasana II" time="1 min" />
          <MiniPose file="triangle-pose.jpg" name="Triangle Pose" sanskrit="Trikonasana" time="1 min" />
        </div>
        <div className="mini-section dim"><header><b>3</b>Cool Down<span>2 poses · 6 min</span></header></div>
      </div>
    </div>
  );
}

function MiniPose({ file, name, sanskrit, time }: { file: string; name: string; sanskrit: string; time: string }) {
  return (
    <div className="mini-pose">
      <Icon name="grip" size={14} />
      <img src={picture(file)} alt="" loading="lazy" />
      <div><strong>{name}</strong><i>{sanskrit}</i></div>
      <span className="dur">{time}</span>
    </div>
  );
}

function PracticeMock() {
  return (
    <div className="lp-visual lp-practice">
      <div className="lp-practice-card card" aria-hidden="true">
        <img src={picture("warrior-ii.jpg")} alt="" loading="lazy" />
        <div className="lp-practice-info">
          <small>Pose 5 of 11 · Standing Flow</small>
          <strong>Warrior II</strong>
          <span className="lp-breath"><Icon name="wind" size={15} />Exhale, sink into the front knee</span>
          <div className="lp-practice-controls">
            <span><Icon name="skipBack" size={18} /></span>
            <span className="play"><Icon name="pause" size={20} /></span>
            <span><Icon name="skipForward" size={18} /></span>
            <span className="lp-music"><Icon name="music" size={15} />Music</span>
          </div>
        </div>
      </div>
      <VoiceSample />
      <div className="lp-floating timer" aria-hidden="true">
        <div className="lp-ring"><span>0:42</span></div>
        <div><small>Hold</small><strong>Warrior II</strong></div>
      </div>
    </div>
  );
}

/** What practice says for Warrior II, in the same natural voice: the pose's name, then its cue */
function VoiceSample() {
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  // Set when someone stops it (or leaves the page), so the next clip doesn't start
  const stopped = useRef(false);

  useEffect(() => () => {
    stopped.current = true;
    audio.current?.pause();
  }, []);

  async function play() {
    if (playing) {
      stopped.current = true;
      audio.current?.pause();
      setPlaying(false);
      return;
    }
    stopped.current = false;
    setPlaying(true);
    try {
      for (const file of ["voice-name.mp3", "voice-cue.mp3"]) {
        if (stopped.current) return;
        const clip = new Audio(picture(file));
        audio.current = clip;
        await new Promise<void>((resolve, reject) => {
          clip.onended = () => setTimeout(resolve, 350);
          clip.onerror = () => reject(new Error("Didn't play"));
          clip.play().catch(reject);
        });
      }
    } catch {
      // The browser wouldn't play it
    }
    if (!stopped.current) setPlaying(false);
  }

  return (
    <button type="button" className={`lp-floating voice ${playing ? "playing" : ""}`} onClick={play} aria-label={playing ? "Stop the practice voice" : "Hear the practice voice"}>
      <span className="lp-floating-icon"><Icon name={playing ? "volume" : "play"} size={18} /></span>
      <div><small>{playing ? "Now speaking" : "Tap to hear"}</small><strong>“Warrior two. Exhale, sink into the front knee.”</strong></div>
    </button>
  );
}

function CommunityMock() {
  return (
    <div className="lp-visual lp-community" aria-hidden="true">
      <div className="lp-shared card">
        <div className="lp-mosaic">
          {["tree-pose.jpg", "downward-facing-dog.jpg", "triangle-pose.jpg", "chair-pose.jpg"].map((file) => <img key={file} src={picture(file)} alt="" loading="lazy" />)}
        </div>
        <div className="lp-shared-body">
          <strong>Sunrise Balance Flow</strong>
          <small>Shared by a yoga teacher · 2 days ago</small>
          <div className="lp-reactions"><span><Icon name="heart" size={15} filled />128</span><span><Icon name="bookmark" size={15} />42</span><span><Icon name="message" size={15} />9</span></div>
        </div>
      </div>
      <div className="lp-discussion card">
        <span className="lp-floating-icon"><Icon name="message" size={18} /></span>
        <div><strong>How long do you hold Warrior II in a beginners' class?</strong><small>12 replies</small></div>
      </div>
    </div>
  );
}
