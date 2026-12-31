import type { ReactNode } from "react";
import { addDays, hotelClock, type Handover, type View } from "./loader.js";

type Item = Handover["items"][number];
type Priority = Item["priority"];

const SECTIONS: { priority: Priority; title: string; count: string; icon: IconName }[] = [
  { priority: "act", title: "Act now", count: "Act now", icon: "alert" },
  { priority: "pending", title: "Pending", count: "Pending", icon: "clock" },
  { priority: "fyi", title: "For your information", count: "FYI", icon: "info" },
];

const STATES: Record<Item["state"], string> = {
  still_open: "Still open",
  new_tonight: "New tonight",
  newly_resolved: "Newly resolved",
  resolved_earlier: "Resolved earlier",
};

const ICONS = {
  building: "M4 21V5l8-2v18M12 8l8 2v11M2 21h20M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2",
  calendar: "M4 6h16v15H4zM4 10h16M8 3v4M16 3v4",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  down: "M6 9l6 6 6-6",
  alert: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5v5.5M12 16.5v.01",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5v.01",
  document: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
};
type IconName = keyof typeof ICONS;

const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

const format = (date: string | Date, options: Intl.DateTimeFormatOptions) =>
  new Date(date).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });
const longDate = (date: string) =>
  `${format(date, { weekday: "long" })} ${format(date, { day: "numeric", month: "long", year: "numeric" })}`;
const shortDate = (date: string) =>
  `${format(date, { weekday: "short" })}, ${format(date, { day: "numeric", month: "short", year: "numeric" })}`;

function DateControl({ date, onDate }: { date: string; onDate: (date: string) => void }) {
  return (
    <div className="dates">
      <button type="button" aria-label="Previous morning" onClick={() => onDate(addDays(date, -1))}>
        <Icon name="left" />
      </button>
      <label>
        <Icon name="calendar" />
        <span>{shortDate(date)}</span>
        <input
          type="date"
          aria-label="Morning date"
          value={date}
          onChange={(event) => event.target.value && onDate(event.target.value)}
          onClick={(event) => event.currentTarget.showPicker()}
        />
      </label>
      <button type="button" aria-label="Next morning" onClick={() => onDate(addDays(date, 1))}>
        <Icon name="right" />
      </button>
    </div>
  );
}

function Source({ id, source, timezone }: { id: string; source: Handover["sources"][string]; timezone: string }) {
  const logged = source.loggedAt
    ? format(hotelClock(source.loggedAt, timezone), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : source.label;
  return (
    <div className="source">
      <p className="source-label">{[id, logged, source.room && `Room ${source.room}`].filter(Boolean).join(" · ")}</p>
      <p className="source-text">{source.text}</p>
      {source.translation && <p className="translation">Machine translation: {source.translation}</p>}
    </div>
  );
}

interface ListProps {
  handover: Handover;
  timezone: string;
  openId: string | null;
  onToggle: (id: string) => void;
}

// A full stop after a short word, as in "Mr.", does not end the sentence.
const firstSentence = (text: string) => text.match(/^[\s\S]*?(?:[。！？]|(?:[^\s.]{3}|\d)[.!?](?=\s|$))/)?.[0] ?? text;

function ItemRow({ item, handover, timezone, openId, onToggle }: ListProps & { item: Item }) {
  const open = openId === item.id;
  return (
    <li>
      <h3>
        <button type="button" className="item" aria-expanded={open} onClick={() => onToggle(item.id)}>
          <span className="item-head">
            <span className="item-title">{item.title}</span>
            <Icon name="down" />
          </span>
          <span className="item-detail">
            {open ? item.detail : item.nextStep ? `Next step: ${item.nextStep}` : firstSentence(item.detail)}
          </span>
          <span className="item-foot">
            <span className={`badge ${item.state}`}>{STATES[item.state]}</span>
            <span className="count">
              <Icon name="document" />
              {item.refs.length} {item.refs.length === 1 ? "source" : "sources"}
            </span>
          </span>
        </button>
      </h3>
      {open && (
        <div className="sources">
          {item.refs.map((ref) => (
            <Source key={ref} id={ref} source={handover.sources[ref]} timezone={timezone} />
          ))}
        </div>
      )}
    </li>
  );
}

function Section({ priority, title, icon, ...list }: ListProps & (typeof SECTIONS)[number]) {
  const items = list.handover.items.filter((item) => item.priority === priority);
  return (
    <section className={`card ${priority}`} id={priority}>
      <h2>
        <Icon name={icon} />
        {title}
        <span className="total">{items.length}</span>
      </h2>
      {items.length === 0 ? (
        <p className="none">No items</p>
      ) : (
        <ul>
          {items.map((item) => (
            <ItemRow key={item.id} item={item} {...list} />
          ))}
        </ul>
      )}
    </section>
  );
}

const Notice = ({ kind, role, children }: { kind: string; role: "status" | "alert"; children: ReactNode }) => (
  <div className={`card notice ${kind}`} role={role}>
    {children}
  </div>
);

interface PageProps {
  view: View;
  openId: string | null;
  onToggle: (id: string) => void;
  onDate: (date: string) => void;
  onRetry: () => void;
}

export function Page({ view, openId, onToggle, onDate, onRetry }: PageProps) {
  const { sample, date } = view;
  const timezone = sample?.hotel.timezone ?? "";
  // Nothing was received at all, which is different from a night whose entries were all omitted.
  const emptyFeed = view.status === "ready" && Object.keys(view.handover.sources).length === 0;
  const handover = view.status === "ready" && !emptyFeed ? view.handover : undefined;
  return (
    <>
      <header>
        <div className="wrap bar">
          <span className="hotel">
            <Icon name="building" />
            {sample?.hotel.name}
          </span>
          {date && <DateControl date={date} onDate={onDate} />}
        </div>
      </header>
      <main className="wrap">
        <div className="title-row">
          <div>
            <h1>Morning handover</h1>
            {date && (
              <p className="shift">
                {longDate(date)}, shift ending 07:00 ({timezone})
              </p>
            )}
          </div>
          {handover && (
            <nav aria-label="Items by priority">
              {SECTIONS.map(({ priority, count }) => (
                <a key={priority} href={`#${priority}`} className={`total-link ${priority}`}>
                  <strong>{handover.items.filter((item) => item.priority === priority).length}</strong> {count}
                </a>
              ))}
            </nav>
          )}
        </div>

        {view.status === "loading" && (
          <Notice kind="loading" role="status">
            <p>Preparing the handover…</p>
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </Notice>
        )}
        {view.status === "failed" && (
          <Notice kind="failed" role="alert">
            <h2>The handover could not be generated</h2>
            <p>This does not mean the night was clear. Try again. If it keeps failing, ask the night team for the log.</p>
            <button type="button" className="primary" onClick={onRetry}>
              Try again
            </button>
          </Notice>
        )}
        {emptyFeed && (
          <Notice kind="warning" role="status">
            <h2>{view.handover.warnings.join(" ")}</h2>
            <p>Check with the night team before assuming all is clear.</p>
          </Notice>
        )}

        {handover && (
          <>
            {handover.warnings.length > 0 && (
              <section className="card notice warning">
                <h2>
                  <Icon name="alert" />
                  Unclear or missing information
                </h2>
                <ul>
                  {handover.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </section>
            )}
            <Section {...SECTIONS[0]} {...{ handover, timezone, openId, onToggle }} />
            <div className="lower">
              <Section {...SECTIONS[1]} {...{ handover, timezone, openId, onToggle }} />
              <Section {...SECTIONS[2]} {...{ handover, timezone, openId, onToggle }} />
            </div>
          </>
        )}
      </main>
    </>
  );
}
