"use client";

import { useActionState, useId, useState, type ChangeEvent } from "react";
import { updateProfileAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/button";
import { FormFeedback } from "@/components/settings/feedback";
import { useUnsavedChanges } from "@/components/settings/use-unsaved-changes";
import { formatDateTimeValue, maxProfileImageBytes } from "@/lib/settings";

type ProfileSettings = {
  name: string; email: string; phoneNumber: string | null; image: string | null;
  accountCreatedAt: Date; dateFormat: "DD_MM_YYYY" | "MM_DD_YYYY" | "YYYY_MM_DD"; timezone: string;
};

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring read-only:bg-muted";

export function ProfileForm({ settings }: { settings: ProfileSettings }) {
  const id = useId();
  const initial = { name: settings.name, phoneNumber: settings.phoneNumber ?? "", image: settings.image ?? "" };
  const [name, setName] = useState(initial.name);
  const [phoneNumber, setPhoneNumber] = useState(initial.phoneNumber);
  const [image, setImage] = useState(initial.image);
  const [photoError, setPhotoError] = useState("");
  const [state, action, pending] = useActionState(updateProfileAction, { error: "" });
  const dirty = name !== initial.name || phoneNumber !== initial.phoneNumber || image !== initial.image;
  useUnsavedChanges(dirty);

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    setPhotoError("");
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setPhotoError("Choose a PNG, JPEG, or WebP image.");
      event.target.value = "";
      return;
    }
    if (file.size > maxProfileImageBytes) {
      setPhotoError("Profile photo must be 512 KB or smaller.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setImage(reader.result);
    };
    reader.onerror = () => setPhotoError("Unable to read the selected image.");
    reader.readAsDataURL(file);
  }

  function cancel() {
    setName(initial.name);
    setPhoneNumber(initial.phoneNumber);
    setImage(initial.image);
    setPhotoError("");
  }

  return <form action={action} className="mt-7 max-w-2xl space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-7">
    <div className="space-y-2">
      <label htmlFor={`${id}-name`} className="text-sm font-medium">Full name</label>
      <input id={`${id}-name`} name="name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} className={field} />
    </div>
    <div className="space-y-2">
      <label htmlFor={`${id}-email`} className="text-sm font-medium">Email address</label>
      <input id={`${id}-email`} value={settings.email} readOnly type="email" className={field} aria-describedby={`${id}-email-help`} />
      <p id={`${id}-email-help`} className="text-xs text-muted-foreground">Your sign-in identifier is protected and cannot be changed here.</p>
    </div>
    <div className="space-y-2">
      <label htmlFor={`${id}-phone`} className="text-sm font-medium">Phone number (optional)</label>
      <input id={`${id}-phone`} name="phoneNumber" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} maxLength={50} inputMode="tel" className={field} />
    </div>
    <div className="space-y-3">
      <span className="block text-sm font-medium">Profile photo (optional)</span>
      <div className="flex flex-wrap items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {image ? <img src={image} alt="Profile photo preview" className="size-16 rounded-full border object-cover" /> : <span aria-hidden="true" className="flex size-16 items-center justify-center rounded-full bg-emerald-100 text-lg font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{settings.name.slice(0, 1).toUpperCase() || "M"}</span>}
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor={`${id}-photo`} className="inline-flex h-9 cursor-pointer items-center rounded-lg border px-3 text-sm font-medium hover:bg-muted">
            Choose image
            <input id={`${id}-photo`} type="file" accept="image/png,image/jpeg,image/webp" onChange={choosePhoto} className="sr-only" />
          </label>
          {image && <Button type="button" variant="outline" onClick={() => setImage("")}>Remove photo</Button>}
        </div>
        <input type="hidden" name="image" value={image} />
      </div>
      <p className="text-xs text-muted-foreground">PNG, JPEG, or WebP up to 512 KB. The image is stored with your owner profile.</p>
      {photoError && <p role="alert" className="text-sm text-destructive">{photoError}</p>}
    </div>
    <div className="rounded-xl bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
      Account created <time dateTime={settings.accountCreatedAt.toISOString()}>{formatDateTimeValue(settings.accountCreatedAt, settings.dateFormat, settings.timezone)}</time>
    </div>
    <FormFeedback state={state} dirty={dirty} />
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending || !dirty} className="h-10 px-4">{pending ? "Saving…" : "Save profile"}</Button>
      <Button type="button" variant="outline" onClick={cancel} disabled={pending || !dirty} className="h-10 px-4">Cancel</Button>
    </div>
  </form>;
}
