"use client";

import { useId, useState, type MouseEvent } from "react";
import NextImage from "next/image";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { TaskDialog } from "@/components/shared/overlays/task-dialog";
import { IG_ASPECT, type InstagramFieldsDTO } from "@server/channels/instagram-fields.types";
import { POST_DESTINATION_KIND, type PostDestinationKind, type PostMediaDTO } from "@server/social/post.types";
import { addCollaborator, addTag, foldSummary, tagsAllowed, type FieldChange } from "./instagram-fold";
import { INSTAGRAM_FOLD_COPY as COPY } from "./social-copy";
import { useInstagramPlaces } from "./useInstagramPlaces";

interface FoldProps {
  orgId: string;
  value: InstagramFieldsDTO;
  onChange: (next: InstagramFieldsDTO) => void;
  media: PostMediaDTO[];
  destinations: PostDestinationKind[];
}

const TAG_SIZES = "(min-width: 1024px) 480px, 100vw";

/** "More for Instagram" (instagram-publishing ux.md): tag people, collaborators and a location, folded to one line. */
export function PostInstagramFold({ orgId, value, onChange, media, destinations }: FoldProps) {
  const [open, setOpen] = useState(false);
  const [tagging, setTagging] = useState(false);
  const feed = destinations.includes(POST_DESTINATION_KIND.IG_FEED);
  const canTag = tagsAllowed(media) && media.some((m) => m.src && !m.missing);

  return (
    <section id="composer-instagram" className="space-y-3 rounded-card border border-border p-3">
      <Button type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal p-0 text-left" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="flex-1">
          <span className="block text-title">{COPY.title}</span>
          <span className="block text-small text-muted-foreground">{foldSummary(value)}</span>
        </span>
        <Icon name={open ? "collapse" : "expand"} />
      </Button>
      {open && (
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-label uppercase text-muted-foreground">{COPY.tagPeople}</p>
            {tagsAllowed(media) ? (
              <>
                <TagList value={value} onChange={onChange} />
                {canTag && (
                  <Button type="button" variant="outline" size="sm" onClick={() => setTagging(true)}>
                    <Icon name="account" className="mr-1" />
                    {COPY.tagPeople}
                  </Button>
                )}
              </>
            ) : (
              <p className="text-small text-muted-foreground">{COPY.tagsOnReel}</p>
            )}
          </div>
          {feed ? (
            <>
              <CollaboratorsField value={value} onChange={onChange} />
              <LocationField orgId={orgId} value={value} onChange={onChange} />
            </>
          ) : (
            <p className="text-small text-muted-foreground">{COPY.notOnStory}</p>
          )}
        </div>
      )}
      {tagging && <TagSheet value={value} onChange={onChange} media={media} onClose={() => setTagging(false)} />}
    </section>
  );
}

function TagList({ value, onChange }: Pick<FoldProps, "value" | "onChange">) {
  if (value.userTags.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {value.userTags.map((t, i) => (
        <li key={`${t.image}-${t.handle}-${i}`}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={COPY.removeTag(t.handle)}
            onClick={() => onChange({ ...value, userTags: value.userTags.filter((_, j) => j !== i) })}
          >
            @{t.handle} · {COPY.tagPicture(t.image + 1)}
            <Icon name="close" size="sm" className="ml-1" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Tap the picture where the person is, then type their username (journey 1; on a phone a pin drops at the tap). */
function TagSheet({ value, onChange, media, onClose }: Pick<FoldProps, "value" | "onChange" | "media"> & { onClose: () => void }) {
  const pictures = media.map((m, i) => ({ m, i })).filter(({ m }) => m.src && !m.missing);
  const [image, setImage] = useState(pictures[0]?.i ?? 0);
  const [pin, setPin] = useState<{ x: number; y: number } | null>(null);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const handleId = useId();
  const src = media[image]?.src;

  function place(event: MouseEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    // A keyboard press has no point: the pin starts in the middle.
    setPin(event.detail === 0 ? { x: 0.5, y: 0.5 } : { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height });
  }
  function add() {
    if (!pin) return;
    const change = addTag(value, { image, typed, ...pin });
    if (apply(change, onChange, setProblem)) {
      setTyped("");
      setPin(null);
    }
  }

  return (
    <TaskDialog open onOpenChange={(o) => !o && onClose()} title={COPY.tagPeople} description={COPY.tapWhere}>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
        {pictures.length > 1 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={COPY.tagPeople}>
            {pictures.map(({ i }) => (
              <Button key={i} type="button" size="sm" variant={i === image ? "default" : "outline"} aria-pressed={i === image} onClick={() => { setImage(i); setPin(null); }}>
                {COPY.tagPicture(i + 1)}
              </Button>
            ))}
          </div>
        )}
        <Button
          type="button"
          variant="ghost"
          aria-label={COPY.tapWhere}
          onClick={place}
          className={`relative h-auto w-full overflow-hidden p-0 ${value.aspect === IG_ASPECT.PORTRAIT ? "aspect-4/5" : "aspect-square"}`}
        >
          {src && <NextImage src={src} alt="" fill sizes={TAG_SIZES} className="object-cover" />}
          {value.userTags
            .filter((t) => t.image === image)
            .map((t, i) => (
              <span key={i} className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-scrim/80 px-2 py-0.5 text-caption text-hero-foreground" style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%` }}>
                @{t.handle}
              </span>
            ))}
          {pin && (
            <span className="absolute -translate-x-1/2 -translate-y-1/2 text-hero-foreground" style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}>
              <Icon name="location" />
            </span>
          )}
        </Button>
        {pin && (
          <div className="space-y-1">
            <Label htmlFor={handleId}>{COPY.tagHandle}</Label>
            <div className="flex gap-2">
              <Input id={handleId} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" aria-invalid={problem ? true : undefined} />
              <Button type="button" onClick={add}>{COPY.add}</Button>
            </div>
            {problem && <p className="text-small text-destructive">{problem}</p>}
          </div>
        )}
        <TagList value={value} onChange={onChange} />
        <Button type="button" className="w-full" onClick={onClose}>{COPY.done}</Button>
      </div>
    </TaskDialog>
  );
}

function apply(change: FieldChange, onChange: (f: InstagramFieldsDTO) => void, setProblem: (p: string | null) => void): boolean {
  if ("problem" in change) {
    setProblem(change.problem);
    return false;
  }
  setProblem(null);
  onChange(change.fields);
  return true;
}

function CollaboratorsField({ value, onChange }: Pick<FoldProps, "value" | "onChange">) {
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  function add() {
    if (apply(addCollaborator(value, typed), onChange, setProblem)) setTyped("");
  }
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-label uppercase text-muted-foreground">{COPY.collaborators}</Label>
      {value.collaborators.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.collaborators.map((c) => (
            <li key={c}>
              <Button type="button" variant="outline" size="sm" aria-label={COPY.removeCollaborator(c)} onClick={() => onChange({ ...value, collaborators: value.collaborators.filter((x) => x !== c) })}>
                @{c}
                <Icon name="close" size="sm" className="ml-1" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          id={id}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          autoComplete="off"
          autoCapitalize="none"
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-error` : undefined}
        />
        <Button type="button" variant="outline" onClick={add}>{COPY.add}</Button>
      </div>
      {problem && <p id={`${id}-error`} className="text-small text-destructive">{problem}</p>}
    </div>
  );
}

function LocationField({ orgId, value, onChange }: Pick<FoldProps, "orgId" | "value" | "onChange">) {
  const [term, setTerm] = useState("");
  const id = useId();
  const { data, isSearching, error, query } = useInstagramPlaces(orgId, term);
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-label uppercase text-muted-foreground">{COPY.location}</Label>
      {value.locationId ? (
        <Button type="button" variant="outline" size="sm" aria-label={COPY.removePlace} onClick={() => onChange({ ...value, locationId: null, locationName: null })}>
          <Icon name="location" className="mr-1" />
          {value.locationName}
          <Icon name="close" size="sm" className="ml-1" />
        </Button>
      ) : (
        <>
          <Input id={id} type="search" value={term} onChange={(e) => setTerm(e.target.value)} placeholder={COPY.searchPlace} autoComplete="off" />
          {isSearching && (
            <p className="flex items-center gap-2 text-small text-muted-foreground">
              <Spinner size="sm" />
              {COPY.searching}
            </p>
          )}
          {!isSearching && error && <p className="text-small text-destructive">{COPY.placesFailed}</p>}
          {!isSearching && !error && query !== "" && data?.length === 0 && <p className="text-small text-muted-foreground">{COPY.noPlaces}</p>}
          {!isSearching && data && data.length > 0 && (
            <ul className="space-y-1">
              {data.map((p) => (
                <li key={p.id}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto w-full justify-start whitespace-normal text-left"
                    onClick={() => {
                      onChange({ ...value, locationId: p.id, locationName: p.name });
                      setTerm("");
                    }}
                  >
                    <span>
                      <span className="block text-body">{p.name}</span>
                      {p.where && <span className="block text-small text-muted-foreground">{p.where}</span>}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
